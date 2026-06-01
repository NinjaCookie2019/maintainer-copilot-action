import fs from 'node:fs';
import path from 'node:path';
import { normalizePath } from './utils.js';

export const defaultConfig = Object.freeze({
  testPatterns: [
    '**/*.test.js',
    '**/*.spec.js',
    '**/*.test.ts',
    '**/*.spec.ts',
    '**/*.test.tsx',
    '**/*.spec.tsx',
    '**/*_test.go',
    '**/test_*.py',
    'tests/**',
    'test/**',
    '__tests__/**',
  ],
  docPatterns: [
    'README.md',
    'CHANGELOG.md',
    'docs/**',
    '**/*.md',
    '**/*.mdx',
  ],
  codePatterns: [
    'src/**',
    'lib/**',
    'app/**',
    'packages/**',
    'cmd/**',
    'internal/**',
    '**/*.js',
    '**/*.jsx',
    '**/*.ts',
    '**/*.tsx',
    '**/*.mjs',
    '**/*.cjs',
    '**/*.py',
    '**/*.go',
    '**/*.rs',
    '**/*.java',
    '**/*.kt',
    '**/*.rb',
    '**/*.php',
    '**/*.cs',
  ],
  dependencyPatterns: [
    'package.json',
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    'requirements.txt',
    'pyproject.toml',
    'poetry.lock',
    'Pipfile.lock',
    'go.mod',
    'go.sum',
    'Cargo.toml',
    'Cargo.lock',
    'Gemfile',
    'Gemfile.lock',
    'composer.json',
    'composer.lock',
  ],
  ignorePatterns: [
    'dist/**',
    'build/**',
    'coverage/**',
    '**/*.min.js',
    '**/*.map',
    '**/generated/**',
    '**/__generated__/**',
  ],
  largePullRequest: {
    changedFiles: 25,
    changedLines: 800,
  },
  riskRules: {
    enabled: true,
  },
});

export function loadConfig(workspace, configFile) {
  const requestedPath = normalizePath(configFile || '.maintainer-copilot.json');
  const fullPath = path.resolve(workspace || process.cwd(), requestedPath);
  if (!fs.existsSync(fullPath)) return structuredClone(defaultConfig);

  const raw = fs.readFileSync(fullPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Could not parse ${requestedPath}: ${error.message}`);
  }

  return mergeConfig(defaultConfig, parsed);
}

export function mergeConfig(base, override) {
  const merged = structuredClone(base);
  for (const [key, value] of Object.entries(override || {})) {
    if (Array.isArray(value)) {
      merged[key] = value;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      merged[key] = { ...(merged[key] || {}), ...value };
    } else {
      merged[key] = value;
    }
  }
  return merged;
}
