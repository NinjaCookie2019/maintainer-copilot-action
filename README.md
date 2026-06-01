# Maintainer Copilot Action

A zero-runtime-dependency GitHub Action for open-source maintainers. It reviews pull requests, summarizes changed files, flags missing tests/docs, highlights risky patterns, and can optionally call the OpenAI Responses API for a richer maintainer review.

The action is intentionally useful without AI: if no `OPENAI_API_KEY` is provided, it falls back to deterministic heuristics.

## What it does

- Summarizes PR size, files changed, additions, and deletions.
- Flags code changes that do not include tests.
- Flags public/API-like changes that may need docs or changelog updates.
- Detects dependency manifest changes.
- Detects common risky patterns such as `eval`, `new Function`, shell execution, disabled TLS verification, weak hashes, `innerHTML`, and likely hardcoded secrets.
- Writes a GitHub job summary.
- Creates or updates a stable PR comment.
- Optionally asks OpenAI for a structured maintainer review.

## Quick start

Create `.github/workflows/maintainer-copilot.yml`:

```yaml
name: Maintainer Copilot

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]

permissions:
  contents: read
  pull-requests: read
  issues: write

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: NinjaCookie2019/maintainer-copilot-action@v0.1.0
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
          post-comment: true
          use-ai: auto
          openai-api-key: ${{ secrets.OPENAI_API_KEY }}
```

For heuristic-only review, omit `openai-api-key` or set `use-ai: false`.

## Optional config

Add `.maintainer-copilot.json` to the repository root:

```json
{
  "testPatterns": ["**/*.test.js", "**/*.spec.js", "tests/**", "test/**"],
  "docPatterns": ["README.md", "docs/**", "**/*.md"],
  "codePatterns": ["src/**", "lib/**", "packages/**"],
  "ignorePatterns": ["dist/**", "coverage/**", "**/*.min.js", "**/generated/**"],
  "largePullRequest": {
    "changedFiles": 25,
    "changedLines": 800
  },
  "riskRules": {
    "enabled": true
  }
}
```

The matcher supports exact files, directory globs like `docs/**`, extension globs like `**/*.ts`, and simple wildcard patterns.

## Inputs

| Input | Default | Description |
| --- | --- | --- |
| `github-token` | `${{ github.token }}` | Token used to read PR files and write/update comments. |
| `openai-api-key` | empty | Optional OpenAI API key. |
| `openai-base-url` | `https://api.openai.com/v1` | OpenAI-compatible base URL. |
| `openai-model` | `gpt-5.5` | Model used for AI review. |
| `use-ai` | `auto` | `auto`, `true`, or `false`. |
| `post-comment` | `true` | Create/update a PR comment. |
| `fail-on` | `never` | Fail on `low`, `medium`, `high`, or `critical`. |
| `max-diff-chars` | `60000` | Max diff chars sent to OpenAI. |
| `config-file` | `.maintainer-copilot.json` | Optional config file path. |
| `include-file-summary` | `true` | Include changed-file summary in the report. |
| `comment-header` | `maintainer-copilot-action` | Stable marker for updating the same PR comment. |

## Outputs

| Output | Description |
| --- | --- |
| `finding-count` | Total number of findings. |
| `highest-severity` | Highest severity detected. |
| `risk-score` | Numeric score computed from findings. |
| `ai-used` | Whether OpenAI review was used. |

## Local development

```bash
npm test
npm run check
```

This project has no runtime npm dependencies. Tests use Node's built-in test runner.

## Design goals

1. Be useful to maintainers immediately.
2. Keep the action easy to audit and fork.
3. Avoid blocking contributors by default.
4. Make AI optional, not mandatory.
5. Keep PR comments stable by updating one bot comment instead of spamming new comments.

## Security notes

- PR diffs may contain sensitive code. Use AI mode only where your project governance allows it.
- The action sends only PR metadata and a truncated diff to the configured OpenAI-compatible API endpoint.
- For untrusted forks, prefer `pull_request` over `pull_request_target` unless you fully understand the security tradeoffs.
- Avoid giving broad tokens to PR workflows. The example only needs `contents: read`, `pull-requests: read`, and `issues: write` for comments.

## Roadmap

- SARIF output.
- More language-specific rules.
- CODEOWNERS-aware review routing.
- CI failure explanation.
- Changelog/release-note checks.
- GitHub Checks annotations.

## License

MIT
