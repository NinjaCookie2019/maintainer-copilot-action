# Demo output

Example PR comment:

```markdown
## Maintainer Copilot review

**Add auth callback handler**

8 files changed, 5 code, 0 test, 1 docs. 3 heuristic findings detected.

| Metric | Value |
| --- | --- |
| Highest severity | high |
| Findings | 3 |
| Risk score | 12 |
| AI review | enabled |
| Files / lines | 8 files, +240/-31 |

### Findings

| Severity | Source | Category | Location | Finding | Suggested action |
| --- | --- | --- | --- | --- | --- |
| high | heuristic | security | src/auth/callback.js:42 | Shell execution added | Prefer argument-array execution APIs and avoid interpolating user-controlled values into shell commands. |
| medium | heuristic | tests | src/auth/callback.js | 5 code files changed, but no test files changed. | Add or update tests that cover the changed behavior, or explain why tests are not needed. |

### Test checklist

- [ ] Add regression tests for changed code paths or document why tests are not needed.
- [ ] Add negative/security tests for the risky path highlighted in the findings.
```
