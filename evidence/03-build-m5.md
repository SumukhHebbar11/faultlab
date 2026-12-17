# Stage 3 · M5 — Evidence capture, explorer and fix verification

**2026-12-17 · Windows 11 · CONDITIONAL GO for M6, bundled fixture only, pending human approval.** M4 was human-approved and its completed session was [recovered](./submission/README.md). M5 did not enable user targets or start M6.

## Verified workflow

1. Run the default HTTP 503 recovery scenario from [the local builder](http://127.0.0.1:4176/scenarios/new). On the broken fixture, inspect the required assertion, its captured viewport and the exact request that produced HTTP 503.
2. Replay the immutable revision on the fixed fixture. Use **Compare with source run** to see the verdict, expected/confirmed fault counts, conditions, assertion delta and corresponding checkpoints. The same two runs in reverse order demonstrate regression detection.
3. Export either a single run or the current comparison. The JSON contains sanitized observations and screenshot descriptors, not images, raw scenario content, user-authored labels, paths to files or a portable artifact link.

Launch the production console with `npm.cmd run build`, then `npm.cmd start -- 4176`. The development Vite server does not run the controller. The M5 working session on port 4176 was seeded through the production controller and independently returned the same verdict pair, PNGs for both run IDs and verified cleanup; its run links expire at controller restart.

## Measured demonstration

Final E2E screenshots show revision `5f0d336f-95f5-47e7-b52f-afc84ca32c49` and SHA-256 `9d69e8f2b11245a7f8f52c8b2fe9d831a1441c85191067d8cd723e5379d44cc5` in both columns. Chromium 160.0.8195.19 completed a synthetic HTTP 503 for the exact `GET /data` rule in each run. Both ended with verified worker and browser cleanup.

| Run | Verdict | Confirmed / expected | Required assertion: expected → observed | Elapsed (context only) | Step 2 PNG |
| --- | --- | --- | --- | ---: | ---: |
| Broken fixture | FAILED | 1/1 | Try again → hidden | 5,211 ms | 9,212 bytes; 48.9 ms capture |
| Fixed fixture | PASSED | 1/1 | Try again → Try again | 2,319 ms | 9,697 bytes; 46.7 ms capture |

The comparison showed **Fix verified for this scenario**; reversing it showed **Regression observed**. In a separate real warning-burst run, the explorer listed exactly 100 captured records and displayed truncation. That run had no confirmed fault and stayed **INCONCLUSIVE**. The screenshots are actual Chromium console views: [Explorer and assertion table](./m5-screenshots/evidence-explorer.png), [assertion-linked screenshot](./m5-screenshots/assertion-screenshot.png) and [side-by-side comparison](./m5-screenshots/comparison.png).

## Implementation decisions

- Keep fault admission, matching, transport/HTTP distinctions, step deadlines and cleanup in the existing worker/supervisor path. Network rows correlate request, response and completion offsets with request number, active step and match ordinal; critical proof is independent of the capped optional capture. Browser warnings, console errors and unhandled page errors are separate categories. Keep reviewed fixture messages verbatim and replace other message text with a redaction marker.
- Follow the approved one-viewport PNG limit. Prioritize a required assertion that stops execution, or capture the last executed step. Do not insert screenshot work between steps or allow capture to extend fault admission. Skip capture with unsettled traffic, after abort, outside the exact fixture, or if the assertion sample cannot be associated safely. Record observation time and actual screenshot start/end. Mask the fixture's inputs, response and echo output. A capture error or budget limit never changes a verdict. Reserve 4 MiB for the optional PNG within the 5 MiB/run evidence cap, at most 200 terminal network rows and 100 console records. Retain at most 50 runs and evict completed records after 30 days or controller restart.
- Retain the existing loopback/Host/Origin checks and per-launch request header. The screenshot API accepts UUID pairs, verifies membership in the requested run, and serves only the owned PNG buffer, never a path. Reads use no-store; React uses authenticated blob fetch, revokes object URLs and renders captured text as text.
- Comparison validates both terminal reports and requires distinct runs, identical revision UUID and validated SHA-256, compatible browser/runner/host/settings, verified cleanup, matching complete fault signatures and supporting required assertion outcomes. Variant and build label are shown, not treated as configuration incompatibility. Duration is contextual. No claim of causation or coverage beyond the tested revision.

## Windows verification

Host: Windows 11 26H2 x64 build 26300.10253; Node 24.18.0, npm 11.5.2, TypeScript 7.0.2, React 19.3.1, Express 5.2.1, Zod 4.6.7, Vite 8.4.4, Playwright 1.66.0 and Chromium Headless Shell 160.0.8195.19. No dependencies were added.

| Command | Observed result |
| --- | --- |
| `npm.cmd run typecheck`; `npm.cmd run build` | Passed strict TypeScript, controller/worker and Job Object compilation, and production Vite build. |
| `npm.cmd run test:unit` | **34/34** (23 shared contract/comparison and 11 runner). Covers capture failure/overflow, missing checkpoints, state changes during capture, console redaction and cap, incompatible settings, proof gaps and all comparison outcomes. |
| `npm.cmd run test:integration` | **27/27**, 85.365 s, including existing M3/M4 tests. Real PNG retrieval validated type, bytes, run/step association, session/origin checks and invalid IDs; real console/page errors and the correlated HTTP row were verified without exporting private control strings. Two 750 ms header holds measured 759.0 and 764.3 ms. Cancellation, timeout and browser/worker interruption kept their original verdict reasons and left zero owned job processes in the tested cases. |
| `node --test --test-name-pattern='healthy response plus' dist/apps/local/src/runner/scenario.integration.js` | **1/1** compiled negative control: passing assertion, 0/1 faults, INCONCLUSIVE, zero active owned job members. |
| `npm.cmd run test:spike` | **19/19**, 37.963 s. Windows browser/renderer integrity 8192/0; no remaining owned job members or connections to the denied synthetic sink. |
| `npm.cmd run test:e2e` | **18/18**, 1.5 min, no retries. Real Chromium covered the assertion-to-screenshot flow (including mask pixels and focus return), search/filter, blob download, replay/compare, regression, missing screenshot, truncation and the existing M2–M4 flows. |
| `node --test scripts/collect-evidence.test.mjs` | **1/1**, private snapshot and public allowlist regression checks. |
| `npm.cmd audit --audit-level=high`; `git diff --check` | Audit reported zero vulnerabilities; no whitespace errors. |

Axe reported no violations across 20 scans: eight shell destinations in both themes, one M4 result, one populated Explorer and the populated Comparison in both themes. Keyboard checks covered focus entering the associated screenshot and returning to the triggering assertion, view selection and export. Comparison had no document-level horizontal overflow at 320 CSS px; data tables use separately focusable horizontal scrollers.

## Codex and Git

Used PowerShell, patch editing, npm/TypeScript/Vite, owned fixture/API probes, Chromium/Playwright and axe, image inspection, local Git and the transcript collector. Consulted brainstorming and writing plans against the approved scope, test-driven development, React best practices, Playwright, systematic debugging, security best practices, verification and commits. The first runner/API checks reproduced absent screenshot metadata and the not-yet-implemented report endpoint. Strict typechecking exposed incompatible design-system button props and the exact-optional types at the IPC/export boundaries; the final checks passed without weakening the schemas. No model, reasoning effort or mode was human-confirmed; any one logged by the collector is runtime telemetry.

Implementation: `d501398`. Completed M4 recovery: `c62ea7c`. The [public rollup](./submission/README.md) was regenerated from the available completed turns; this M5 turn is still active during generation. This record and reviewed synthetic PNGs document M5 now. Recover the closed turn and regenerate the rollup before competition submission, as described in the [collection guide](./collection.md). Private logs and extracts stay outside Git. Nothing was published remotely.

## Limits and handoff

Windows Narrator was not manually exercised. An expired record, ambiguous checkpoint, redacted mismatch, active traffic, interrupted run or timed-out capture can leave no image. One checkpoint cannot depict all intermediate state. Network rows describe observed terminal requests; interruptions can leave uncompleted traffic unrepresented. Full durable retention, scenario library, complete playground and independent Chromium egress verification are not M5 work. User-supplied targets remain disabled.
