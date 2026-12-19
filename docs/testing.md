# Testing FaultLab

Use the [Windows setup](installation.md) and build first. The real-browser and compiled checks are Windows release-host checks; a hosted CI pass would not replace them. Test stores are isolated from the default application store. See [Stage 7 execution](../evidence/07-ship.md) for the fresh release validation. The project has no standalone lint script.

| Command | Coverage | Final Stage 5 result |
| --- | --- | --- |
| `npm.cmd run typecheck` | Strict Node, contracts and both React workspaces | Passed |
| `npm.cmd run build` | Compiled controller and guardian, both Vite bundles | Passed |
| `npm.cmd run test:unit` | Vitest: contract and revision validation, matcher/verdict/proof consistency, comparison, evidence constraints and retention | 41 passed (27 contract + 14 local) |
| `npm.cmd run test:integration` | Node test runner: real worker/browser, API, idempotency/cancel, storage and restart, containment and critical write failure | 32 passed |
| `npm.cmd run test:spike` | Real Chromium and gateway controls: sandbox samples, fixture policy, response hold and process cleanup | 19 passed |
| `node --test --test-concurrency=1 dist/apps/local/src/runner/scenario.integration.js` | Checks production-compiled worker path with the scenario controls | 24 passed |
| `npm.cmd run test:e2e` | Playwright on the built controller: routes, form, live monitor, evidence, replay, persistence, retention, layout and accessibility | 39 passed; zero retries |
| `npm.cmd run test:release` | Focused Playwright subset: guided flow, healthy variants, retry focus, fixture contract, four faults, missing-fault and repeated replay | 7 cases included in the 39 above; 7 passed separately in [Stage 6](../evidence/06-document.md) |
| `node --test scripts/collect-evidence.test.mjs` | Collector workspace filtering, prefix handling, stability and public projection | 1 passed |

Integration and spike pre-scripts compile the guardian. E2E uses one worker and zero retries. Run a focused regression with `npm.cmd run test:e2e -- tests/e2e/stage5-review.spec.ts --workers=1 --retries=0`; the release subset is not additional unique cases, and compiled scenario checks overlap source integration. The matrix/repeat rows are browser runs within tests, not independently named tests. Do not add those row counts to test totals.

## Interpreting crash cleanup

The table above is historical. The current spike suite has **20** cases. The [real browser test](../apps/local/src/runner/browser.test.ts) kills a worker during a live hold and still requires verified browser/renderer membership and integrity, partial observation without release or completed proof, zero final job members, and cleanup within five seconds. The guardian reports `exit total active remaining`: `remaining` (reported in Node as `reaped`) is sampled **before** job termination, not a count of processes the guardian killed. Chromium can exit first.

The [additional control](../apps/local/src/runner/guardian.test.ts) starts a [bounded synthetic descendant](../tests/guardian-worker.ts) only after job assignment. It waits for liveness, kills just the worker and requires `exit 2 0 1` from the real guardian. To exercise both after building, run `node --test --test-concurrency=1 --test-name-pattern=workerCrash apps/local/src/runner/browser.test.ts apps/local/src/runner/guardian.test.ts`. This diagnostic subset is not a substitute for the complete spike suite. The published v0.1.0 archive retains the original 19 tests.

## Reviewed measurements

The [final Stage 5 record](../evidence/05-review.md#final-windows-candidate) is for product/test commit `c0d25cf` (Windows 11 x64, Node 24.18.0, npm 11.5.2, Headless Shell 160.0.8195.19). [Findings](../evidence/05-review-findings.md) retain the earlier 36/39 pass and corrections; it is not the final result. [Stage 4](04-test.md) is the historical baseline; [Stage 6](../evidence/06-document.md) is a separate setup rerun, not a replacement for Stage 5.

- [Repeat ledger](../evidence/05-review-artifacts/repeat-gate.json): 10 Broken failures and 10 Fixed passes, distinct runs, one revision, and 1 expected / 1 matched / 1 confirmed 503 with verified cleanup each. Observed acceptance-to-finish times were 2,554–2,685 ms (Broken) and 995–1,056 ms (Fixed). These are observations, not benchmarks or disk-commit latency.
- [Missing-fault control](../evidence/05-review-artifacts/missing-fault.json): three passing recovery assertions with zero matches/confirmations were INCONCLUSIVE. Separate [fault matrix](../evidence/05-review-artifacts/fault-matrix.json) covered both variants for all four modes. [Deadline](../evidence/05-review-artifacts/watchdog.json) overrode confirmed proof and passing required assertions.
- Accessibility coverage included keyboard workflows, 96 responsive layout cells, and 24 axe scans without tagged violations in the Stage 5 exploration. Layout cells are not axe scans, and axe does not substitute for assistive-technology use. **Narrator speech verification, the four-person human usability pilot, and independent-machine setup remain incomplete.** See the [pilot protocol](04-usability-pilot.md).
