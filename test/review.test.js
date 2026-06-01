import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../src/config.js';
import { analyzePullRequest, combineReviews } from '../src/review.js';
import { formatMarkdownReport } from '../src/report.js';

function review(files) {
  return analyzePullRequest({
    pullRequest: { title: 'Example PR' },
    files,
    diff: '',
    config: defaultConfig,
  });
}

test('flags code changes without tests', () => {
  const result = review([
    {
      filename: 'src/math.js',
      additions: 10,
      deletions: 2,
      changes: 12,
      patch: '+export function add(a, b) { return a + b; }',
    },
  ]);

  assert.equal(result.findings.some((finding) => finding.title === 'Code changed without tests'), true);
  assert.equal(result.highestSeverity, 'medium');
});

test('does not require tests for docs-only changes', () => {
  const result = review([
    {
      filename: 'README.md',
      additions: 5,
      deletions: 0,
      changes: 5,
      patch: '+New docs',
    },
  ]);

  assert.equal(result.findings.some((finding) => finding.category === 'tests'), false);
});

test('detects potential hardcoded secrets', () => {
  const result = review([
    {
      filename: 'src/config.js',
      additions: 1,
      deletions: 0,
      changes: 1,
      patch: '+const apiKey = "sk-this-is-a-demo-secret";',
    },
  ]);

  const secret = result.findings.find((finding) => finding.title === 'Potential hardcoded secret');
  assert.equal(secret?.severity, 'critical');
});

test('combines AI and heuristic reviews', () => {
  const base = review([
    {
      filename: 'src/index.js',
      additions: 2,
      deletions: 0,
      changes: 2,
      patch: '+export function main() {}',
    },
  ]);

  const combined = combineReviews(base, {
    used: true,
    summary: 'AI summary',
    findings: [
      {
        title: 'Consider edge cases',
        severity: 'low',
        category: 'tests',
        reason: 'No edge-case tests are visible.',
        suggestion: 'Add tests for empty input.',
      },
    ],
    questions: ['What happens on empty input?'],
    testsToAdd: ['Add empty-input test.'],
    docsToUpdate: [],
    error: null,
  });

  assert.equal(combined.ai.used, true);
  assert.equal(combined.summary, 'AI summary');
  assert.equal(combined.findings.some((finding) => finding.title === 'Consider edge cases'), true);
});

test('markdown report includes stable marker', () => {
  const result = review([]);
  const markdown = formatMarkdownReport({ review: result, pullRequest: { title: 'Example' }, markerName: 'demo-marker' });
  assert.match(markdown, /<!-- demo-marker -->/);
  assert.match(markdown, /Maintainer Copilot review/);
});
