# FaultLab — challenge log

Competition context: Build with Codex (GeeksforGeeks in collaboration with OpenAI), per the project brief. Submission targets are an original public GitHub repo with commit history, `AGENTS.md` and tests; a Codex evidence pack; and a live URL or runnable release. Use only original code and synthetic data; no employer code, customer data or credentials.

## Lifecycle progress

| Stage | Status | Record |
| --- | --- | --- |
| 1. Understand | Complete; human-approved Conditional GO | [Findings](./01-understand.md) · [Codex evidence](../evidence/01-understand.md) |
| 2. Plan | Complete; human-approved | [Plan](./02-plan.md) · [Codex evidence](../evidence/02-plan.md) · [Contributor instructions](../AGENTS.md) |
| 3. Build | M1–M6 approved. M6.5 NO-GO for developer-owned targets. M7 complete and conditionally human-approved for bundled fixtures only. | [M1: Browser feasibility and security](../evidence/03-build-m1.md) · [M2: React foundation and contracts](../evidence/03-build-m2.md) · [M3: Scenario engine](../evidence/03-build-m3.md) · [M4: Scenario builder and monitor](../evidence/03-build-m4.md) · [M5: Evidence and fix verification](../evidence/03-build-m5.md) · [M6: Local persistence and recovery](../evidence/03-build-m6.md) · [M6.5: Local app feasibility](../evidence/03-build-m6.5.md) · [M7: Guided demos and Build verification](../evidence/03-build-m7.md) |
| 4. Test | Conditionally human-approved for bundled fixtures only | [Report](./04-test.md) · [Execution evidence](../evidence/04-test.md) · [Defect register](../evidence/04-test-defects.md) |
| 5. Review | Independent review recorded; remediation and verification pending | [Review](./05-review.md) · [Register](../evidence/05-review-findings.md) |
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
| 2026-12-17 | Approve M1 with the bundled-demo-only restriction and approve the Codex evidence collector. Authorize M2 only; no publication. | Human authorization |
| 2026-12-17 | M2: React console and versioned shared contracts verified. Strict typecheck/build passed; 11 contract, 6 browser and 19 M1 spike tests passed. User target URLs remain disabled. | CONDITIONAL GO for demo-only M3, subject to separate human authorization |
| 2026-12-17 | Approve M2 and authorize M3 exclusively. Keep bundled demo and exact GET only; assess other methods without implementing them. Local commits only. | Human authorization |
| 2026-12-17 | M3: verified four correlated faults, bounded steps, immutable replay, negative controls and lifecycle cleanup. Typecheck/build passed; 18 unit, 23 integration, 19 spike, 6 shell E2E and 1 collector tests passed. Independent egress still unverified. | CONDITIONAL GO for demo-only M4, subject to separate human authorization |
| 2026-12-17 | Approve M3 with the bundled-demo-only restriction and authorize M4 exclusively. Recover the completed M3 Codex session; no remote publication. | Human authorization |
| 2026-12-17 | M4: exact-revision broken/fixed replay, real four-fault workflow, authenticated session API, resumable monitoring and cancellation verified. 18 unit, 25 integration, 19 spike, 16 Chromium E2E and 1 collector checks passed; strict typecheck/build passed. Session data is temporary and independent egress confinement remains unverified. | CONDITIONAL GO for bundled-demo-only M5, subject to explicit human approval |
| 2026-12-17 | Approve M4 and authorize M5 only: actual browser evidence, same-revision fix verification and bounded JSON export. Recover the completed M4 Codex turn; do not publish or enable external targets. | Human authorization |
| 2026-12-17 | M5: authenticated evidence, exact-revision FAILED → PASSED and reverse regression verified with 1/1 HTTP 503 fault proof each. Windows gates: 34 unit, 27 integration, 19 spike, 18 Chromium E2E and 1 collector test passed, plus the compiled missing-fault control. Typecheck/build passed. Evidence remains session-local; independent Chromium egress confinement remains unverified. | CONDITIONAL GO for bundled-fixture-only M6, subject to separate human authorization |
| 2026-12-18 | Approve M5 and authorize M6 only: scenario library, versioned JSON persistence, retention and crash recovery. Recover the completed M5 session; keep execution bundled-fixture-only and commits local. | Human authorization |
| 2026-12-18 | M6: saved, executed and reopened the original failed run after restart; replayed the identical revision to PASSED with 1/1 confirmed HTTP 503 on both. A second restart retained both PNGs and the verified comparison. A killed controller recovered an interrupted run without replay or fix verification. Typecheck/build, 36 unit, 32 integration, 19 spike, 20 Chromium E2E, 1 compiled control and 1 collector test passed. | CONDITIONAL GO for bundled-fixture-only M7; no advancement without human approval. |
| 2026-12-18 | Approve M6 and authorize only a time-boxed M6.5 feasibility investigation with local branch experiments on synthetic targets. No production enablement, elevation, system firewall changes or M7. | Human authorization |
| 2026-12-18 | M6.5: recovered M6. The test app and confirmed 503 worked, but the denied sink saw 10 WebRTC UDP packets with zero gateway forwards. A tighter flag was not an independent boundary. The native AppContainer client reached no sinks, but Chromium failed to render. A replacement server could reuse an approved port. [Measurements, failed gates and alternatives](../evidence/03-build-m6.5.md). | **NO-GO for developer-owned apps.** Retain the bundled resilience lab. No M7 or new runtime work without separate approval. |
| 2026-12-18 | Accept M6.5's NO-GO, recover the completed session, and proceed from the M6 baseline with M7 only. Preserve the experimental branch; no user targets, publication or formal Test. | Human authorization |
| 2026-12-18 | M7: three bundled React examples, four validated templates, guided evidence and replay, polished first-run flow. Windows isolated-checkout install and production startup passed. Ten broken failures and ten fixed passes on one immutable revision, with 1/1 confirmed 503 per run. Three no-fault controls stayed INCONCLUSIVE despite passing assertions. Restart persistence, existing security/cleanup regressions and 34 axe scans verified. [Results and remaining limitations](../evidence/03-build-m7.md). | **CONDITIONAL GO for bundled-fixture-only Stage 4 — Test.** No advancement until explicitly authorized. |
| 2026-12-18 | Conditionally approve Stage 3 and authorize Stage 4 only at verified M7 baseline `04c8e42`. Recover the completed M7 Codex session. Keep all execution restricted to bundled fixtures and all commits local. | Human authorization |
| 2026-12-18 | Stage 4: full M7 Chromium regression rerun passed 27/27 at zero retries. Five product defects fixed and two planned-versus-built items retained for Review. No false green in missing, extra, partial or interrupted controls. Narrator speech and the four-person pilot remain pending. | **CONDITIONAL GO for bundled-fixture-only Stage 5 — Review.** Await separate human approval; no publication. |
| 2026-12-18 | Conditionally approve Stage 4 and authorize Stage 5 only. Verify the Stage 4 branch, collect its session, review before bounded corrections, keep M6.5 NO-GO and commit locally. | Human authorization; no Stage 6 or shipping. |
