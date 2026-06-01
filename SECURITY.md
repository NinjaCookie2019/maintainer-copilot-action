# Security Policy

## Reporting a vulnerability

Please open a private security advisory on GitHub or contact the maintainers listed in the repository metadata.

## Data handling

When AI review is enabled, this action sends pull request metadata and a truncated diff to the configured OpenAI-compatible endpoint. Do not enable AI review for repositories where this violates your security, privacy, or contributor policies.

The heuristic-only mode does not call external AI services.

## Recommended workflow permissions

```yaml
permissions:
  contents: read
  pull-requests: read
  issues: write
```

Use `pull_request_target` only after reviewing GitHub's security implications for workflows that run in the base repository context.
