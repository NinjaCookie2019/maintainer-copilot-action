import {
  computeRiskScore,
  highestSeverity,
  matchesAny,
  normalizePath,
  normalizeSeverity,
  severityRank,
  uniq,
} from './utils.js';

const RISK_PATTERNS = [
  {
    title: 'Dynamic code execution added',
    severity: 'high',
    category: 'security',
    regex: /\b(eval\s*\(|new\s+Function\s*\()/,
    suggestion: 'Avoid dynamic code execution or add strict input validation and tests proving untrusted input cannot reach it.',
  },
  {
    title: 'Shell execution added',
    severity: 'high',
    category: 'security',
    regex: /\b(child_process\.(exec|execSync)|exec\s*\(|execSync\s*\()/,
    suggestion: 'Prefer argument-array execution APIs and avoid interpolating user-controlled values into shell commands.',
  },
  {
    title: 'TLS certificate verification may be disabled',
    severity: 'high',
    category: 'security',
    regex: /(rejectUnauthorized\s*:\s*false|verify\s*=\s*False|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0)/,
    suggestion: 'Keep TLS verification enabled unless this is limited to local tests with clear safeguards.',
  },
  {
    title: 'Potential hardcoded secret',
    severity: 'critical',
    category: 'security',
    regex: /\b(api[_-]?key|token|secret|password|private[_-]?key)\b\s*[:=]\s*['"][^'"\s]{12,}['"]/i,
    suggestion: 'Move secrets to a secret store or CI secret, rotate exposed credentials, and add a regression test if applicable.',
  },
  {
    title: 'Weak hash algorithm added',
    severity: 'medium',
    category: 'security',
    regex: /(createHash\(['"](md5|sha1)['"]\)|hashlib\.(md5|sha1)\()/,
    suggestion: 'Use a stronger algorithm such as SHA-256 unless this is a non-security checksum and documented as such.',
  },
  {
    title: 'HTML injection-sensitive API added',
    severity: 'medium',
    category: 'security',
    regex: /(dangerouslySetInnerHTML|\.innerHTML\s*=)/,
    suggestion: 'Ensure values are sanitized, encoded, or replaced with safer DOM/text APIs.',
  },
  {
    title: 'Raw SQL construction may need review',
    severity: 'medium',
    category: 'security',
    regex: /(SELECT|INSERT|UPDATE|DELETE)\s+.*(\+|\$\{|%s|\.format\()/i,
    suggestion: 'Prefer parameterized queries and add tests for user-controlled input.',
  },
];

export function analyzePullRequest({ pullRequest = {}, files = [], diff = '', config }) {
  const normalizedFiles = files.map(normalizeFile).filter((file) => !matchesAny(file.filename, config.ignorePatterns));
  const codeFiles = normalizedFiles.filter((file) => isCodeFile(file.filename, config));
  const testFiles = normalizedFiles.filter((file) => matchesAny(file.filename, config.testPatterns));
  const docFiles = normalizedFiles.filter((file) => matchesAny(file.filename, config.docPatterns));
  const dependencyFiles = normalizedFiles.filter((file) => matchesAny(file.filename, config.dependencyPatterns));
  const findings = [];

  const totalAdditions = sum(normalizedFiles, 'additions');
  const totalDeletions = sum(normalizedFiles, 'deletions');
  const changedLines = totalAdditions + totalDeletions;

  if (normalizedFiles.length >= Number(config.largePullRequest?.changedFiles || 25) || changedLines >= Number(config.largePullRequest?.changedLines || 800)) {
    findings.push({
      source: 'heuristic',
      title: 'Large pull request',
      severity: 'low',
      category: 'maintainability',
      reason: `This PR changes ${normalizedFiles.length} files and ${changedLines} total lines.`,
      suggestion: 'Consider splitting large changes or adding a reviewer guide in the PR description.',
    });
  }

  const nonTestCodeFiles = codeFiles.filter((file) => !matchesAny(file.filename, config.testPatterns));
  if (nonTestCodeFiles.length > 0 && testFiles.length === 0) {
    findings.push({
      source: 'heuristic',
      title: 'Code changed without tests',
      severity: nonTestCodeFiles.length >= 5 || totalAdditions >= 250 ? 'high' : 'medium',
      category: 'tests',
      reason: `${nonTestCodeFiles.length} code file${nonTestCodeFiles.length === 1 ? '' : 's'} changed, but no test files changed.`,
      suggestion: 'Add or update tests that cover the changed behavior, or explain why tests are not needed.',
      file: nonTestCodeFiles[0]?.filename,
    });
  }

  const publicApiCandidates = codeFiles.filter((file) => hasPublicApiSignal(file.patch));
  if (publicApiCandidates.length > 0 && docFiles.length === 0) {
    findings.push({
      source: 'heuristic',
      title: 'Public/API-like change may need docs',
      severity: 'medium',
      category: 'docs',
      reason: `${publicApiCandidates.length} changed file${publicApiCandidates.length === 1 ? '' : 's'} appear to add or change exported/public API surface, but no docs changed.`,
      suggestion: 'Update README/docs/examples or add a PR note explaining why documentation is unchanged.',
      file: publicApiCandidates[0]?.filename,
    });
  }

  if (dependencyFiles.length > 0) {
    findings.push({
      source: 'heuristic',
      title: 'Dependency manifest changed',
      severity: 'low',
      category: 'release',
      reason: `${dependencyFiles.map((file) => file.filename).join(', ')} changed.`,
      suggestion: 'Confirm lockfiles are updated, dependency risk is acceptable, and release notes mention any user-facing impact.',
      file: dependencyFiles[0]?.filename,
    });
  }

  if (config.riskRules?.enabled !== false) {
    findings.push(...detectRiskPatterns(normalizedFiles));
  }

  const testsToAdd = buildTestsChecklist({ codeFiles, testFiles, findings });
  const docsToUpdate = buildDocsChecklist({ publicApiCandidates, docFiles, dependencyFiles });
  const summary = buildHeuristicSummary({ pullRequest, normalizedFiles, codeFiles, testFiles, docFiles, dependencyFiles, findings });

  return finalizeReview({
    summary,
    findings,
    testsToAdd,
    docsToUpdate,
    questions: buildReviewerQuestions({ findings, dependencyFiles, publicApiCandidates }),
    files: normalizedFiles,
    stats: {
      changedFiles: normalizedFiles.length,
      additions: totalAdditions,
      deletions: totalDeletions,
      changedLines,
      codeFiles: codeFiles.length,
      testFiles: testFiles.length,
      docFiles: docFiles.length,
      dependencyFiles: dependencyFiles.length,
    },
    ai: { used: false, error: null },
  });
}

export function combineReviews(heuristicReview, aiReview) {
  const aiFindings = (aiReview?.findings || []).map((finding) => ({ ...finding, source: 'ai' }));
  const findings = dedupeFindings([...heuristicReview.findings, ...aiFindings]).map((finding) => ({
    ...finding,
    severity: normalizeSeverity(finding.severity),
  }));

  return finalizeReview({
    ...heuristicReview,
    summary: aiReview?.summary || heuristicReview.summary,
    findings,
    questions: uniq([...(aiReview?.questions || []), ...(heuristicReview.questions || [])]),
    testsToAdd: uniq([...(aiReview?.testsToAdd || []), ...(heuristicReview.testsToAdd || [])]),
    docsToUpdate: uniq([...(aiReview?.docsToUpdate || []), ...(heuristicReview.docsToUpdate || [])]),
    ai: {
      used: Boolean(aiReview?.used),
      error: aiReview?.error || null,
    },
  });
}

function finalizeReview(review) {
  const findings = (review.findings || []).map((finding) => ({
    ...finding,
    severity: normalizeSeverity(finding.severity),
  }));
  const highest = highestSeverity(findings);
  return {
    ...review,
    findings,
    highestSeverity: highest,
    riskScore: computeRiskScore(findings),
    findingCount: findings.length,
  };
}

function normalizeFile(file) {
  return {
    filename: normalizePath(file.filename || file.path || ''),
    status: file.status || 'modified',
    additions: Number(file.additions || 0),
    deletions: Number(file.deletions || 0),
    changes: Number(file.changes || Number(file.additions || 0) + Number(file.deletions || 0)),
    patch: String(file.patch || ''),
  };
}

function sum(files, key) {
  return files.reduce((total, file) => total + Number(file[key] || 0), 0);
}

function isCodeFile(filePath, config) {
  return matchesAny(filePath, config.codePatterns) && !matchesAny(filePath, config.docPatterns) && !matchesAny(filePath, config.testPatterns) && !matchesAny(filePath, config.dependencyPatterns);
}

function hasPublicApiSignal(patch = '') {
  const addedLines = String(patch)
    .split('\n')
    .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    .join('\n');

  return /\b(export\s+(async\s+)?(function|class|const|let|var|interface|type)|module\.exports|exports\.|public\s+(class|interface|fun|function)|def\s+[A-Za-z_][\w]*\s*\(|class\s+[A-Z][\w]*|func\s+[A-Z][\w]*\s*\()/m.test(addedLines);
}

function detectRiskPatterns(files) {
  const findings = [];
  for (const file of files) {
    const addedLines = String(file.patch || '')
      .split('\n')
      .map((line, index) => ({ line, index: index + 1 }))
      .filter(({ line }) => line.startsWith('+') && !line.startsWith('+++'));

    for (const { line, index } of addedLines) {
      for (const rule of RISK_PATTERNS) {
        if (rule.regex.test(line)) {
          findings.push({
            source: 'heuristic',
            title: rule.title,
            severity: rule.severity,
            category: rule.category,
            file: file.filename,
            line: index,
            reason: `Added line matches a risky pattern: \`${trimCodeLine(line.slice(1))}\``,
            suggestion: rule.suggestion,
          });
        }
      }
    }
  }
  return dedupeFindings(findings);
}

function trimCodeLine(line) {
  const trimmed = String(line || '').trim();
  return trimmed.length > 160 ? `${trimmed.slice(0, 157)}...` : trimmed;
}

function buildTestsChecklist({ codeFiles, testFiles, findings }) {
  const checklist = [];
  if (codeFiles.length > 0 && testFiles.length === 0) {
    checklist.push('Add regression tests for changed code paths or document why tests are not needed.');
  }
  if (findings.some((finding) => ['security', 'tests'].includes(finding.category))) {
    checklist.push('Add negative/security tests for the risky path highlighted in the findings.');
  }
  return checklist;
}

function buildDocsChecklist({ publicApiCandidates, docFiles, dependencyFiles }) {
  const checklist = [];
  if (publicApiCandidates.length > 0 && docFiles.length === 0) {
    checklist.push('Update README/docs/examples for the changed public API surface.');
  }
  if (dependencyFiles.length > 0) {
    checklist.push('Mention dependency changes in the changelog/release notes when user-visible.');
  }
  return checklist;
}

function buildReviewerQuestions({ findings, dependencyFiles, publicApiCandidates }) {
  const questions = [];
  if (findings.some((finding) => severityRank[finding.severity] >= severityRank.high)) {
    questions.push('What safeguards or tests prove the high-risk change is safe?');
  }
  if (dependencyFiles.length > 0) {
    questions.push('Are dependency updates pinned/locked and compatible with supported environments?');
  }
  if (publicApiCandidates.length > 0) {
    questions.push('Is this a breaking change, and does the version/changelog reflect that?');
  }
  return questions;
}

function buildHeuristicSummary({ normalizedFiles, codeFiles, testFiles, docFiles, dependencyFiles, findings }) {
  const pieces = [
    `${normalizedFiles.length} file${normalizedFiles.length === 1 ? '' : 's'} changed`,
    `${codeFiles.length} code`,
    `${testFiles.length} test`,
    `${docFiles.length} docs`,
  ];
  if (dependencyFiles.length) pieces.push(`${dependencyFiles.length} dependency manifest`);
  const findingText = findings.length === 0 ? 'No heuristic findings were detected.' : `${findings.length} heuristic finding${findings.length === 1 ? '' : 's'} detected.`;
  return `${pieces.join(', ')}. ${findingText}`;
}

function dedupeFindings(findings) {
  const seen = new Set();
  const results = [];
  for (const finding of findings) {
    const key = [finding.title, finding.file || '', finding.line || '', finding.reason || ''].join('|').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(finding);
  }
  return results;
}
