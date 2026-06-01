import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultConfig, loadConfig, mergeConfig } from '../src/config.js';
import { matchesAny } from '../src/utils.js';

test('mergeConfig overrides arrays and nested values', () => {
  const merged = mergeConfig(defaultConfig, {
    testPatterns: ['custom-tests/**'],
    largePullRequest: { changedFiles: 5 },
  });

  assert.deepEqual(merged.testPatterns, ['custom-tests/**']);
  assert.equal(merged.largePullRequest.changedFiles, 5);
  assert.equal(merged.largePullRequest.changedLines, defaultConfig.largePullRequest.changedLines);
});

test('loadConfig returns defaults when file is missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-'));
  const loaded = loadConfig(dir, '.maintainer-copilot.json');
  assert.deepEqual(loaded.testPatterns, defaultConfig.testPatterns);
});

test('loadConfig reads JSON config', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-'));
  fs.writeFileSync(path.join(dir, '.maintainer-copilot.json'), JSON.stringify({ docPatterns: ['site/docs/**'] }));
  const loaded = loadConfig(dir, '.maintainer-copilot.json');
  assert.deepEqual(loaded.docPatterns, ['site/docs/**']);
});

test('glob matching supports common patterns', () => {
  assert.equal(matchesAny('src/foo/bar.ts', ['src/**']), true);
  assert.equal(matchesAny('tests/unit/math.test.js', ['**/*.test.js']), true);
  assert.equal(matchesAny('README.md', ['README.md']), true);
  assert.equal(matchesAny('dist/app.js', ['src/**']), false);
});
