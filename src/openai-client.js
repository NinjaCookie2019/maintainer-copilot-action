import { extractJsonObject, truncate } from './utils.js';

export async function runOpenAIReview({
  apiKey,
  baseUrl = 'https://api.openai.com/v1',
  model = 'gpt-5.5',
  pullRequest,
  files,
  diff,
  maxDiffChars = 60000,
}) {
  if (!apiKey) {
    return { used: false, summary: '', findings: [], questions: [], testsToAdd: [], docsToUpdate: [], error: null };
  }

  const safeBaseUrl = String(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const limitedDiff = truncate(diff, maxDiffChars);
  const instructions = [
    'You are an assistant for open-source maintainers reviewing pull requests.',
    'Be concise, practical, and careful. Do not invent files or facts that are not in the diff.',
    'Return JSON only. Do not wrap the result in markdown.',
    'Use severities: low, medium, high, critical.',
  ].join('\n');

  const input = JSON.stringify({
    task: 'Review this pull request for maintainability, tests, docs, risk, and reviewer questions.',
    expectedJsonShape: {
      summary: 'string',
      findings: [
        {
          title: 'string',
          severity: 'low|medium|high|critical',
          file: 'optional string',
          line: 'optional number',
          reason: 'string',
          suggestion: 'string',
          category: 'tests|docs|security|maintainability|release|other',
        },
      ],
      questions: ['string'],
      testsToAdd: ['string'],
      docsToUpdate: ['string'],
    },
    pullRequest: {
      title: pullRequest?.title,
      body: pullRequest?.body,
      user: pullRequest?.user?.login,
      base: pullRequest?.base?.ref,
      head: pullRequest?.head?.ref,
    },
    changedFiles: files.map((file) => ({
      filename: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      changes: file.changes,
    })),
    diff: limitedDiff,
  });

  try {
    const response = await fetch(`${safeBaseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions,
        input,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload?.error?.message || payload?.message || `${response.status} ${response.statusText}`;
      return { used: true, summary: '', findings: [], questions: [], testsToAdd: [], docsToUpdate: [], error: message };
    }

    const outputText = payload.output_text || collectOutputText(payload);
    const parsed = extractJsonObject(outputText);
    if (!parsed) {
      return {
        used: true,
        summary: outputText ? truncate(outputText, 2000) : '',
        findings: [],
        questions: [],
        testsToAdd: [],
        docsToUpdate: [],
        error: 'OpenAI response was not valid JSON.',
      };
    }

    return {
      used: true,
      summary: String(parsed.summary || '').trim(),
      findings: normalizeAiFindings(parsed.findings),
      questions: normalizeStringArray(parsed.questions),
      testsToAdd: normalizeStringArray(parsed.testsToAdd || parsed.tests_to_add),
      docsToUpdate: normalizeStringArray(parsed.docsToUpdate || parsed.docs_to_update),
      error: null,
    };
  } catch (error) {
    return { used: true, summary: '', findings: [], questions: [], testsToAdd: [], docsToUpdate: [], error: error.message };
  }
}

function collectOutputText(payload) {
  const chunks = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === 'output_text' && content?.text) chunks.push(content.text);
    }
  }
  return chunks.join('\n').trim();
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || '').trim()).filter(Boolean).slice(0, 8);
}

function normalizeAiFindings(findings) {
  if (!Array.isArray(findings)) return [];
  return findings
    .map((finding) => ({
      source: 'ai',
      title: String(finding?.title || 'AI review finding').trim(),
      severity: normalizeAiSeverity(finding?.severity),
      file: finding?.file ? String(finding.file) : undefined,
      line: Number.isFinite(Number(finding?.line)) ? Number(finding.line) : undefined,
      reason: String(finding?.reason || '').trim(),
      suggestion: String(finding?.suggestion || '').trim(),
      category: String(finding?.category || 'other').trim(),
    }))
    .filter((finding) => finding.reason || finding.suggestion || finding.title)
    .slice(0, 12);
}

function normalizeAiSeverity(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['low', 'medium', 'high', 'critical'].includes(normalized)) return normalized;
  return 'low';
}
