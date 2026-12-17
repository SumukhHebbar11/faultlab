# Stage 3 · M4 — Visual builder, local REST and live execution

**2026-12-17 · Windows 11 · CONDITIONAL GO for M5, bundled fixture only, pending human approval.** The human approved M3 and authorized M4. No M5 implementation or remote publication. Independent Chromium egress confinement remains unverified; user targets remain disabled.

## Run it locally

From the repository root on the pinned Windows x64 setup: `npm.cmd ci`, `npx.cmd playwright install chromium --only-shell`, `npm.cmd run build`, then `npm.cmd start`. Open <http://127.0.0.1:4175/scenarios/new>. The production build is served by Express; the Vite-only preview does not provide execution. Runs and revisions are launch-local: up to 100 revisions, 50 retained runs, and 256 start intents. Restart clears them. The bundled fixture has exact `GET /data`; another syntactically valid path is useful as a missing-fault control, not another target.

## What changed

- The [builder](../apps/web/src/features/scenario-builder.tsx) validates the same contract as the controller. It supports descriptions, four fault editors, exact locators, ordered click/fill/assertions, an assertion deadline of 100–8,000 ms, linked field errors and a configuration preview. The server freezes the revision and computes its canonical SHA-256 before admission; variant and build label stay in the run envelope. The new optional description leaves canonical serialization of old descriptionless revisions unchanged.
- The [controller](../apps/local/src/api/server.ts) implements `/api/v1`: `GET /session`, `GET /capabilities`, `POST /scenarios`, `GET/POST /runs`, `GET /runs/:id`, `POST /runs/:id/cancel`, and `GET /runs/:id/events`. A per-launch token authorizes records belonging to that controller; it stays in memory and travels only in the authenticated request header after bootstrap, never in a URL, cookie, storage or evidence. Host checks reject alternate hosts; mutations require exact Origin; unrelated fetch origins are rejected even with a token. Strict schemas, a 192 KiB JSON cap, no compressed JSON, CSP, no framing, rate limits and stream bounds supplement the loopback bind. One active run, no queue; duplicate request ID + same inputs returns the same run, different input or busy returns `409`.
- The [monitor](../apps/web/src/features/run-monitor.tsx) shows worker-reported browser readiness, steps, match and application, confirmed proof, cleanup and verdict. Fault application is not confirmation. The [client](../apps/web/src/features/run-connection.ts) uses authenticated fetch SSE, a monotonic cursor, a 256-event server ring and 15 s heartbeats. An interrupted stream reconciles with a GET snapshot, then resumes from its cursor. Missing replay history requests a snapshot reset. A slow subscriber is dropped; unmount aborts the connection, not the running worker. Cancellation is `202` before commit, and `200` without altering an already committed result. The controller waits for the existing Windows supervisor before committing terminal state and reports whether cleanup was verified.
- The result renders elapsed duration, expected/confirmed counts, passed/failed/skipped assertions, sanitized proof and reasons, and same-revision replay. Verdict precedence remains `EXECUTION ERROR` → `INCONCLUSIVE` → `FAILED` → `PASSED`. Detailed evidence exploration, durable library, polished demo and comparison remain outside M4.

## Observed outcomes

| Chromium control | Observed result |
| --- | --- |
| Frozen HTTP 503 revision, broken → fixed | `FAILED` → `PASSED`, with **1/1** confirmed on both; the revision UUID and digest were identical. Chromium completed HTTP 503; the fixed recovery assertion passed. |
| Response hold and cancel | The live UI showed a matched and applied hold at **0/1** confirmed. Cancelling produced `EXECUTION ERROR / CANCELLED`; a late cancel left the result unchanged. A new replay was admitted only after verified cleanup and completed with **1/1** proof. |
| Transport abort and override | Both `PASSED` with **1/1** confirmed and the expected UI. Abort had no HTTP response; override completed HTTP 200 with verified bytes. |
| Missing match and execution error | A passing absence assertion with **0/1** confirmed gave `INCONCLUSIVE / MISSING_FAULT`. An unmatched click gave `EXECUTION ERROR / ACTION_FAILED`, with the subsequent assertion skipped. |
| Double submit and interrupted monitor | One start request, one run, one accepted event. A real SSE response was interrupted, reconnected, unmounted and reopened from the same run link. The API independently replayed a missing event suffix in sequence and verified both sides of terminal cancellation. |
| Origin and accessibility | An unrelated browser origin could not bootstrap, start, cancel or read events. Direct HTTP checks verified denial independently of browser CORS. Keyboard step edits, linked validation errors, focus, both themes, 320 CSS px reflow and automated axe scans passed. Windows Narrator was not manually exercised. |

## Verification and evidence

Host: Windows 11 26H2 x64 build 26300.10253; Node 24.18.0, npm 11.5.2, TypeScript 7.0.2, Express 5.2.1, Zod 4.6.7, Vite 8.4.4, Playwright 1.66.0 and Chromium Headless Shell 160.0.8195.19.

| Command | Result |
| --- | --- |
| `npm.cmd ci --no-fund` in a clean temporary workspace; `npm.cmd audit --audit-level=high` | Lockfile installation passed; audit reported 0 vulnerabilities. |
| `npm.cmd run typecheck`; `npm.cmd run build` | Passed strict TypeScript, compiled controller/worker, Windows guardian and production web build. |
| Authenticated `GET /api/v1/capabilities` on the restarted production console | A regression check first reproduced `browserInstalled: false` while the headless-only install was executing runs. After fixing detection, the API reported `browserInstalled: true`, `demoOnly`, and `sessionMemory`; the app responded HTTP 200 on `127.0.0.1:4175` only. |
| `npm.cmd run test:unit` | 18/18 (11 shared contracts + 7 M3 engine). |
| `npm.cmd run test:integration` | 25/25 (23 M3 runner + 2 local HTTP/SSE integration tests), 73.750 s in the final headless-detection sweep. |
| `node --test --test-name-pattern="healthy response plus" dist/apps/local/src/runner/scenario.integration.js` | 1/1 compiled negative control; `INCONCLUSIVE`, 0/1 confirmed. |
| `npm.cmd run test:spike` | 19/19 M1 browser and gateway checks, 37.564 s in the final sweep; sampled browser/renderer integrity 8192/0, no owned job processes left, and no denied-site connections. |
| `npm.cmd run test:e2e` | 16/16 (6 M2 shell + 10 M4), around 1.2 min, Chromium, zero retries. |
| `node --test scripts/collect-evidence.test.mjs` | 1/1. |
| `node scripts/collect-evidence.mjs` | Regenerated five completed sessions, including reviewed M3. The M4 turn was still active. |

Reviewed E2E screenshots: [builder](./m4-screenshots/scenario-builder.png), [live monitor during the held response](./m4-screenshots/live-monitor.png), [completed fixed result](./m4-screenshots/completed-result.png). These are synthetic console screenshots, not the M5 artifact pipeline. The live image shows **2.3 s** elapsed and **0/1** proofs; the completed image shows **2.4 s**, **1/1**, and verified worker/browser cleanup.

Codex used PowerShell, patch editing, TypeScript/npm, local REST and browser testing, screenshot inspection, Git and the evidence collector. Consulted skills included brainstorming/writing plans against the approved plan, React/shadcn/UI, security, test-driven development, Playwright, systematic debugging, verification and commits. Development checks first exposed a Vite preview port lock, an unsupported button prop, and test-harness assumptions: DevTools offline mode did not reliably interrupt an already-open stream, title-only selection was ambiguous in the real run list, and a deliberate missing-record `404` belonged in its own recovery test. Final tests abort an actual response without replacing its bytes and select the original run URL. The 16 shell and one completed-result axe scans found no violations. No model, reasoning setting or mode was human-confirmed.

Tested M4 implementation: `f2046da`. Retrospective [M3 collection](./submission/README.md) is committed in `ef96927`. The [collector](./collection.md) excludes the still-active M4 turn from public rollups and rejects a review entry before its turn is complete. M4's outcomes are recorded here; add the turn to the reviewed rollup and regenerate after it closes, before submission. Raw logs and snapshots remain private and Git-ignored. Full release and independent confinement gates are not claimed.
