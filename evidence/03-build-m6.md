# Stage 3 · M6 — Scenario library, persistence and recovery

**2026-12-18 · Windows 11 · CONDITIONAL GO for bundled-fixture-only M7, pending human approval.** M5 was human-approved and its completed Codex session was recovered in `dbd287f`. M6 implementation: `26de84c`. No remote publication or M7 implementation.

## Observed restart workflow

Saved the scenario in the React builder, ran the broken fixture, stopped and reopened the production controller against the same local directory, and fetched the failed result and decoded screenshot from authenticated endpoints. Replayed the original revision against the fixed fixture, saved the comparison, then restarted again. The dashboard showed one saved scenario, one failure, one pass and one verified fix. Opening the saved comparison returned the same assertion delta and both decoded PNGs.

Both runs used revision `95fdb5bf-c2ae-487f-ad98-46ba0b0ab34e` and SHA-256 `a19ebdf4de01189863f6039ed24cded5e6df38c14cdb0d3e2eff3fbfa0a96ecb`. Both confirmed one of one synthetic HTTP 503 faults and reported verified worker/browser cleanup.

| Variant | Stored run ID | Verdict | Required assertion | Duration | Checkpoint PNG |
| --- | --- | --- | --- | ---: | ---: |
| Broken | `fb84e68f-a3f2-4e0a-9a33-c92e90d53a68` | FAILED | Failed | 5,234 ms | 9,212 bytes |
| Fixed | `b15770d6-779d-4077-ae45-07d680a9ea82` | PASSED | Passed | 2,382 ms | 9,697 bytes |

Reviewed, unmodified synthetic Chromium screenshots: [library](./m6-screenshots/scenario-library.png) · [revision history](./m6-screenshots/revision-history.png) · [run history](./m6-screenshots/run-history.png) · [dashboard](./m6-screenshots/dashboard.png). The library explicitly marks that its latest execution used an older revision after an edit.

## Recovery, integrity and privacy

- A separate Chromium E2E test killed the controller after the intended fault was applied during a live hold. Reopening recovered `EXECUTION_ERROR / INTERRUPTED`, zero durable fault confirmations, no verified cleanup claim and no automatic replay. Reusing the original request key returned the same run ID. A subsequent deliberate replay could not make the interrupted run verify a fix.
- Integration checks exercised conflicting edits and settings writes, a duplicate and an archive without losing runnable revisions, a second controller denied the same directory, a stopped terminal commit, partial JSON, future versions, preserved older revisions after a digest mismatch, a Windows junction and hard link, and a same-length tampered PNG. The blocked commit produced no SSE terminal event; reopening its preserved admission recovered an interruption. The test simulated a write failure; it did not physically exhaust the disk.
- The retention check lowered the diagnostics cap to one run, retired the oldest PNG, cleared the remaining optional diagnostics explicitly and reopened both directional comparisons. Stored verdicts and proof did not change. Tested viewport and capture preferences reached a real Chromium run. [Storage layout, migration and recovery](../docs/03-local-storage.md).
- Loopback Host, origin and per-launch token checks remain in place for reads, writes, SSE and PNGs. Evidence omits sensitive request material and masks synthetic input/echo regions. No dependency, target method, user URL or authentication automation was added. Independent Chromium egress confinement is still unverified.

## Verification

Windows 11 26H2 x64 build 26300.10253; Node 24.18.0, npm 11.5.2, TypeScript 7.0.2, Playwright 1.66.0, Chromium Headless Shell 160.0.8195.19.

| Command | Actual result |
| --- | --- |
| `npm.cmd run typecheck`; `npm.cmd run build` | Passed strict TypeScript, controller/worker and Windows Job Object compilation, and production Vite build. |
| `npm.cmd run test:unit` | **36/36** (23 shared, 13 runner/storage). |
| `npm.cmd run test:integration` | **32/32**, 99.148 s. Includes all M3–M5 integration checks and five M6 storage checks. |
| `npm.cmd run test:spike` | **19/19**, 36.728 s. Sandbox integrity levels 8192/0; zero owned job members remained in checked runs. |
| `node --test --test-name-pattern='healthy response plus' dist/apps/local/src/runner/scenario.integration.js` | **1/1** compiled control: assertion passed, zero matching faults, INCONCLUSIVE, no surviving owned processes. |
| `npm.cmd run test:e2e` | **20/20**, 2.0 min, no retries. All M2–M5 flows plus both M6 restart cases. Four populated M6 axe scans had no violations; keyboard testing covered save, replay, archive confirmation and Escape focus return. |
| `node --test scripts/collect-evidence.test.mjs` | **1/1**. |
| `npm.cmd audit --audit-level=high`; `git diff --check` | Zero reported vulnerabilities; no whitespace errors. |

## Codex evidence and limits

Used PowerShell, patch editing, npm/TypeScript/Vite, Windows loopback APIs and process control, Playwright/Chromium, axe, image inspection, local Git and the evidence collector. Consulted brainstorming, plan-writing, test-driven development, React guidance, shadcn, Playwright, systematic debugging, security best practices, verification and commit skills. The first storage test returned 404 for missing edit routes; strict checks exposed parameter properties unsupported by Node's strip-only mode. Early browser testing exposed an incorrect form locator; a port already in use was left undisturbed. Screenshot review exposed an ambiguous latest verdict after edit; the final UI and E2E assert the original execution revision. No model, reasoning effort or mode was human-confirmed.

The [public rollup](./submission/README.md) was regenerated for available completed sessions and includes the reviewed M5 turn. The active M6 turn is documented here; collect it after it closes before submission. No private extracts or runtime data were staged. Process interruption was tested, not physical power-loss durability or Narrator. Optional evidence can expire; archived records and comparisons remain, with no in-console permanent history deletion.

An isolated [local demonstration](http://127.0.0.1:4178) was seeded through the production controller after the gates. Authenticated API checks found one failed and one passed stored run, verified cleanup, two retrievable PNGs and one saved verified comparison. It uses a separate local data directory, not the default store.
