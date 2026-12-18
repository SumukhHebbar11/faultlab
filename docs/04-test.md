# FaultLab — Stage 4: Test

**Recommendation: CONDITIONAL GO for Stage 5 — Review, bundled fixtures only.** Stage 4 verifies the Windows fixture release candidate, not a release or Stage 5 authorization. The [M6.5 NO-GO for developer-owned targets](../evidence/03-build-m6.5.md) stands. Stage 3 was conditionally human-approved; no remote changes were made.

## What was tested

The Stage 4 baseline was commit `04c8e42`. A fresh isolated Windows 11 worktree was built from the pinned dependencies and pinned Chromium. Production Chromium tests used separate temporary stores, including fresh first-run, session restart and abrupt interruption controls. The developer's normal store and existing preview were not used. Acceptance measurements ran with zero retries. The [risk and acceptance matrix](../evidence/04-test-matrix.md) maps the original regression tests and new cases to the approved M1–M7 gates.

The core claim held: a saved scenario failed on the broken fixture and passed on the fixed fixture using the **same revision and digest**, with the intended fault independently confirmed in both executions. HTTP errors, aborts, overrides and response holds had distinct evidence. A passing assertion alone never converted a missing or partial fault into a pass in the exercised cases. The targeted local boundary checks held; they do not establish network confinement.

## Defects and handoff

The [register](../evidence/04-test-defects.md) records seven findings: no critical, two high, four medium and one low. Five bounded fixes cover stale edit/retry, comparison focus and invalid-link feedback, horizontal overflow, and cancellation focus. Initial failures and screenshots remain in the evidence. Two plan-to-product discrepancies remain for Review: Settings does not display Chromium installation status, and M6 intentionally retained terminal history rather than offering permanent per-run deletion.

Before any shipping decision, run the [four-person usability pilot](./04-usability-pilot.md) and verify Narrator speech for the guided path, cancellation and error recovery. As planned, the success threshold is at least three of four first-time participants finishing unassisted within ten minutes after setup. Both human-observation checks are pending; no results were simulated. A second physical machine or clean OS image was not available; the clean checkout, caches and data isolated application provisioning on the existing Windows release host.

See the [execution record](../evidence/04-test.md) for suite counts, raw-measurement links and limitations, and the [challenge log](./challenge-log.md) for the lifecycle decision. **Stage 5 has not started.**
