# Contributing

Thanks for helping improve Maintainer Copilot Action.

## Development

```bash
npm test
npm run check
```

The project intentionally avoids runtime dependencies. Please discuss any new dependency before adding it.

## Pull request guidelines

- Keep rules explainable and deterministic when possible.
- Add tests for new heuristics.
- Do not add rules that require sending code to a third-party service unless they are explicitly behind configuration.
- Keep comments actionable and respectful to contributors.

## Good first issues

- Add language-specific public API detectors.
- Improve glob matching while keeping zero dependencies.
- Add examples for Python, Go, and Rust projects.
- Add SARIF output.
