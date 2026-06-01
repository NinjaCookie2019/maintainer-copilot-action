import { severityRank, summarizeFile } from './utils.js';

export function formatMarkdownReport({ review, pullRequest, includeFileSummary = true, markerName = 'maintainer-copilot-action' }) {
  const marker = `<!-- ${markerName} -->`;
  const prTitle = pullRequest?.title ? escapeMarkdown(pullRequest.title) : 'Pull request';
  const lines = [
    marker,
    `## Maintainer Copilot review`,
    '',
    `**${prTitle}**`,
    '',
    review.summary || 'Review completed.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Highest severity | ${renderSeverity(review.highestSeverity)} |`,
    `| Findings | ${review.findingCount} |`,
    `| Risk score | ${review.riskScore} |`,
    `| AI review | ${review.ai?.used ? 'enabled' : 'not used'}${review.ai?.error ? ` (error: ${escapeMarkdown(review.ai.error)})` : ''} |`,
    `| Files / lines | ${review.stats?.changedFiles ?? 0} files, +${review.stats?.additions ?? 0}/-${review.stats?.deletions ?? 0} |`,
    '',
  ];

  if (review.findings.length > 0) {
    lines.push('### Findings', '');
    lines.push('| Severity | Source | Category | Location | Finding | Suggested action |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const finding of review.findings.sort(compareFindings)) {
      const location = finding.file ? `${escapeMarkdown(finding.file)}${finding.line ? `:${finding.line}` : ''}` : 'General';
      lines.push(`| ${renderSeverity(finding.severity)} | ${escapeMarkdown(finding.source || 'heuristic')} | ${escapeMarkdown(finding.category || 'other')} | ${location} | ${escapeMarkdown(finding.reason || finding.title)} | ${escapeMarkdown(finding.suggestion || 'Review manually.')} |`);
    }
    lines.push('');
  } else {
    lines.push('### Findings', '', 'No findings detected by the configured checks.', '');
  }

  if (review.testsToAdd?.length) {
    lines.push('### Test checklist', '');
    for (const item of review.testsToAdd) lines.push(`- [ ] ${escapeMarkdown(item)}`);
    lines.push('');
  }

  if (review.docsToUpdate?.length) {
    lines.push('### Docs / release checklist', '');
    for (const item of review.docsToUpdate) lines.push(`- [ ] ${escapeMarkdown(item)}`);
    lines.push('');
  }

  if (review.questions?.length) {
    lines.push('### Reviewer questions', '');
    for (const item of review.questions) lines.push(`- ${escapeMarkdown(item)}`);
    lines.push('');
  }

  if (includeFileSummary && review.files?.length) {
    lines.push('### Changed files', '');
    for (const file of review.files.slice(0, 40)) lines.push(`- ${escapeMarkdown(summarizeFile(file))}`);
    if (review.files.length > 40) lines.push(`- …and ${review.files.length - 40} more file(s)`);
    lines.push('');
  }

  lines.push('---');
  lines.push('_Maintainer Copilot is a review assistant. Maintainers make the final call._');
  return lines.join('\n');
}

export function formatJobSummary(review) {
  return [
    '# Maintainer Copilot',
    '',
    `- Highest severity: ${review.highestSeverity}`,
    `- Findings: ${review.findingCount}`,
    `- Risk score: ${review.riskScore}`,
    `- AI used: ${review.ai?.used ? 'yes' : 'no'}`,
    '',
    review.summary || 'Review completed.',
  ].join('\n');
}

function compareFindings(a, b) {
  const severityDelta = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
  if (severityDelta !== 0) return severityDelta;
  return String(a.title || '').localeCompare(String(b.title || ''));
}

function renderSeverity(severity) {
  const normalized = String(severity || 'none').toLowerCase();
  const labels = {
    none: 'none',
    low: 'low',
    medium: 'medium',
    high: 'high',
    critical: 'critical',
  };
  return labels[normalized] || escapeMarkdown(normalized);
}

function escapeMarkdown(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
