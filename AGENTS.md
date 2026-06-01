# Agent instructions

This repository contains a zero-runtime-dependency GitHub Action written in modern Node.js.

## Commands

- `npm test` runs the Node built-in test suite.
- `npm run lint:syntax` checks JavaScript syntax.
- `npm run check` runs syntax checks and tests.

## Project rules

- Keep runtime dependencies at zero unless maintainers explicitly approve a dependency.
- Prefer deterministic heuristics over AI-only behavior.
- AI features must remain optional and must degrade gracefully.
- Keep PR comments actionable and respectful.
- Add or update tests for every new heuristic.
- Avoid logging secrets, raw tokens, or full API responses.

## Important files

- `src/index.js`: GitHub Action entrypoint.
- `src/review.js`: deterministic review heuristics.
- `src/openai-client.js`: optional OpenAI Responses API integration.
- `src/github-client.js`: minimal GitHub REST client.
- `src/report.js`: Markdown and job-summary formatting.
- `test/`: built-in Node test runner tests.
