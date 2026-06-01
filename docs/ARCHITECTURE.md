# Architecture

Maintainer Copilot Action has four small layers:

1. **GitHub IO**: `src/github-client.js` reads PR files/diffs and creates or updates a PR comment using the GitHub REST API.
2. **Heuristic review**: `src/review.js` categorizes files, detects missing tests/docs, and scans added lines for common risk patterns.
3. **Optional AI review**: `src/openai-client.js` sends PR metadata and a truncated diff to an OpenAI-compatible Responses API endpoint when configured.
4. **Reporting**: `src/report.js` renders Markdown for a PR comment and the GitHub job summary.

The action is designed to be useful without AI. AI mode is additive and never required for the deterministic checks to run.

## Data flow

```text
GitHub pull_request event
        |
        v
Read PR files + diff
        |
        +--> Heuristic review
        |
        +--> Optional AI review
        |
        v
Merge findings + compute severity/risk
        |
        +--> Write job summary
        +--> Upsert PR comment
        +--> Set outputs / optional workflow failure
```

## Privacy boundary

In heuristic-only mode, no PR diff is sent to an AI provider. In AI mode, the action sends PR metadata, file summaries, and a truncated diff to the configured OpenAI-compatible endpoint.
