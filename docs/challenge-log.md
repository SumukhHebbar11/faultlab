# FaultLab — challenge log

Competition context: Build with Codex (GeeksforGeeks in collaboration with OpenAI), per the project brief. Submission targets are an original public GitHub repo with commit history, `AGENTS.md` and tests; a Codex evidence pack; and a live URL or runnable release. Use only original code and synthetic data; no employer code, customer data or credentials.

## Lifecycle progress

| Stage | Status | Record |
| --- | --- | --- |
| 1. Understand | Complete; human-approved Conditional GO | [Findings](./01-understand.md) · [Codex evidence](../evidence/01-understand.md) |
| 2. Plan | Complete; human-approved | [Plan](./02-plan.md) · [Codex evidence](../evidence/02-plan.md) · [Contributor instructions](../AGENTS.md) |
| 3. Build | M1 gates executed; demo-only fallback. Awaiting human review; M2 not authorized. | [Browser feasibility and security](../evidence/03-build-m1.md) |
| 4. Test | Not started | — |
| 5. Review | Not started | — |
| 6. Document | Not started | — |
| 7. Ship | Not started | — |
| 8. Automate | Not started | — |

## Decision history

| Date | Decision or recommendation | Status |
| --- | --- | --- |
| 2026-12-17 | Keep React and TypeScript central, require actual browser evidence, and keep work local during Stage 1. | Required by project brief |
| 2026-12-17 | Judge differentiation on a confirmed fault tied to an explicit UI check and unchanged fail→fix replay, not fault injection alone. | Human-approved direction in Stage 2 brief |
| 2026-12-17 | Conditional GO for a Windows 11 initial release, trusted same-origin development targets and one unauthenticated rule per scenario; bundled fixture only if confinement cannot be verified. | Human-approved Stage 1 outcome and Stage 2 scope |
| 2026-12-17 | Plan a local controller, isolated run worker, immutable revisions and verified fault-backed verdicts. Validate on Windows 11 beginning with M1. | Stage 2 recommendation; no implementation or runtime validation |
| 2026-12-17 | Approve Stage 2 and begin Stage 3 exclusively for M1, with local commits and no publication. | Human authorization |
| 2026-12-17 | Windows 11 spike: 19/19 checks passed, including response hold, sandbox and job cleanup. Independent process egress unverified; keep user URLs disabled. | M1 recommendation: CONDITIONAL GO for demo-only M2, subject to human review |
