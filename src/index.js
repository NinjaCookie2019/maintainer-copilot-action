#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { createGitHubClient, getPullRequestNumber, getRepositoryParts, readGitHubEvent } from './github-client.js';
import { runOpenAIReview } from './openai-client.js';
import { analyzePullRequest, combineReviews } from './review.js';
import { formatJobSummary, formatMarkdownReport } from './report.js';
import { asBool, asInt, getActionInput, notice, setOutput, severityRank, warning } from './utils.js';

async function main() {
  const inputs = readInputs();
  const event = readGitHubEvent();
  const eventName = process.env.GITHUB_EVENT_NAME || 'unknown';
  const pullNumber = getPullRequestNumber(event);

  if (!pullNumber || !event.pull_request) {
    notice(`Maintainer Copilot only reviews pull_request events. Current event: ${eventName}.`);
    return;
  }

  const { owner, repo } = getRepositoryParts();
  const github = createGitHubClient({ token: inputs.githubToken, owner, repo });
  const workspace = process.env.GITHUB_WORKSPACE || process.cwd();
  const config = loadConfig(workspace, inputs.configFile);

  notice(`Reviewing ${owner}/${repo}#${pullNumber}`);
  const [files, diff] = await Promise.all([
    github.listPullRequestFiles(pullNumber),
    github.getPullRequestDiff(pullNumber),
  ]);

  const heuristicReview = analyzePullRequest({
    pullRequest: event.pull_request,
    files,
    diff,
    config,
  });

  const shouldUseAi = decideAiMode(inputs.useAi, inputs.openaiApiKey);
  let aiReview = { used: false, summary: '', findings: [], questions: [], testsToAdd: [], docsToUpdate: [], error: null };
  if (shouldUseAi) {
    aiReview = await runOpenAIReview({
      apiKey: inputs.openaiApiKey,
      baseUrl: inputs.openaiBaseUrl,
      model: inputs.openaiModel,
      pullRequest: event.pull_request,
      files,
      diff,
      maxDiffChars: inputs.maxDiffChars,
    });
    if (aiReview.error) warning(`OpenAI review failed: ${aiReview.error}`);
  }

  const review = combineReviews(heuristicReview, aiReview);
  const markerName = inputs.commentHeader;
  const marker = `<!-- ${markerName} -->`;
  const markdown = formatMarkdownReport({
    review,
    pullRequest: event.pull_request,
    includeFileSummary: inputs.includeFileSummary,
    markerName,
  });

  await writeJobSummary(formatJobSummary(review));

  for (const finding of review.findings) {
    if (severityRank[finding.severity] >= severityRank.high) {
      warning(finding.title || finding.reason || 'High severity finding', finding.file ? { file: finding.file, line: finding.line } : {});
    }
  }

  if (inputs.postComment) {
    await github.upsertIssueComment(pullNumber, marker, markdown);
    notice('PR comment created or updated.');
  }

  setOutput('finding-count', review.findingCount);
  setOutput('highest-severity', review.highestSeverity);
  setOutput('risk-score', review.riskScore);
  setOutput('ai-used', review.ai?.used ? 'true' : 'false');

  maybeFail(review.highestSeverity, inputs.failOn);
}

function readInputs() {
  return {
    githubToken: getActionInput('github-token', process.env.GITHUB_TOKEN || ''),
    openaiApiKey: getActionInput('openai-api-key', process.env.OPENAI_API_KEY || ''),
    openaiBaseUrl: getActionInput('openai-base-url', 'https://api.openai.com/v1'),
    openaiModel: getActionInput('openai-model', 'gpt-5.5'),
    useAi: getActionInput('use-ai', 'auto'),
    postComment: asBool(getActionInput('post-comment', 'true'), true),
    failOn: getActionInput('fail-on', 'never').trim().toLowerCase(),
    maxDiffChars: asInt(getActionInput('max-diff-chars', '60000'), 60000),
    configFile: getActionInput('config-file', '.maintainer-copilot.json'),
    includeFileSummary: asBool(getActionInput('include-file-summary', 'true'), true),
    commentHeader: getActionInput('comment-header', 'maintainer-copilot-action'),
  };
}

function decideAiMode(mode, apiKey) {
  const normalized = String(mode || 'auto').trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return Boolean(apiKey);
  return Boolean(apiKey);
}

async function writeJobSummary(markdown) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  const summaryPath = path.resolve(process.env.GITHUB_STEP_SUMMARY);
  await fs.promises.appendFile(summaryPath, `${markdown}\n`, 'utf8');
}

function maybeFail(highest, failOn) {
  const normalized = String(failOn || 'never').toLowerCase();
  if (normalized === 'never' || normalized === 'none') return;
  if (!(normalized in severityRank)) {
    warning(`Unknown fail-on severity '${failOn}'. Expected never, low, medium, high, or critical.`);
    return;
  }
  if (severityRank[highest] >= severityRank[normalized]) {
    throw new Error(`Maintainer Copilot found ${highest} severity findings; fail-on is set to ${normalized}.`);
  }
}

main().catch((error) => {
  console.error(`::error::${String(error.message || error).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
  process.exit(1);
});
