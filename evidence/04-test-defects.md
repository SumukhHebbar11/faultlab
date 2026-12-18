# Stage 4 — defect register

**Severity** describes impact; **priority** describes when to act. Critical = safety boundary breach or false pass; high = core workflow/reflow blocked; medium = meaningful degraded path or an unmet plan item; low = recoverable feedback problem. Product releases must remain bundled-fixture-only.

| ID | Severity / priority | Module | Disposition |
| --- | --- | --- | --- |
| FL-T04-01 | High / P1 | Scenario Builder | Fixed; verified against a real busy controller |
| FL-T04-02 | Medium / P1 | Comparison, keyboard focus | Fixed; verified in Chromium |
| FL-T04-03 | Low / P2 | Comparison, deep links | Fixed; verified in Chromium |
| FL-T04-04 | High / P1 | Shared page header, reflow | Fixed; verified with both themes and all sampled widths |
| FL-T04-05 | Medium / P1 | Run Details, cancellation focus | Fixed; post-fix keyboard evidence below |
| FL-T04-06 | Medium / P2 | Settings, browser prerequisite visibility | Open plan-to-product gap; human scope decision |
| FL-T04-07 | Medium / P2 | Run history, permanent deletion | Open documented plan-to-product variance; human scope decision |

**Totals:** 0 critical, 2 high, 4 medium, 1 low. Five bounded fixes; two plan-to-product gaps remain. The independent confinement gate and pending Narrator/participant measurements are tracked as scope and verification limitations, not new Stage 4 product defects.

## FL-T04-01 — A saved edit becomes stale after a busy run

- **Reproduce:** Save a scenario, edit its title, start a separate long bundled-fixture run, then click **Run scenario** in the editor. Wait for the busy error, cancel the other run, select Fixed, and click **Run scenario** again.
- **Expected:** The initial attempt commits the edit once. Changing the run variant uses the saved revision and does not create another scenario or revision.
- **Observed:** The successful save moved the head, but the editor discarded the pending run when the variant changed and tried to write against the original head. It reported “The scenario changed or was archived” without admitting the run.
- **Evidence:** [Before screenshot](./04-test-artifacts/FL-T04-01-stale-revision.png); baseline browser check did not reach PASSED. After the patch the candidate passed with the exact saved revision and two total historical revisions, not three.
- **Release impact / remediation:** Blocks recovery from otherwise safe busy handling, with no false verdict. Retain the last committed revision independently from the admission intent and use it as the next base.

## FL-T04-02 — The comparison result is not reached after keyboard submit

- **Reproduce:** From a completed run, open **Compare this run**, select the same run as candidate, and press Enter on **Compare runs**.
- **Expected:** Focus goes to the submitted result, including an inconclusive result. The user can continue from the heading and read the validation reason.
- **Observed:** The picker remounted and the outcome was visible but not focused. The inconclusive verdict itself was correct.
- **Evidence:** [Before screenshot](./04-test-artifacts/FL-T04-02-comparison-focus.png) plus the failing Chromium focus assertion; the same check passed after the patch.
- **Release impact / remediation:** A keyboard or assistive-technology user can lose their place at the final step. Move focus to an explicitly submitted result or request error, without stealing it on ordinary deep-link load.

## FL-T04-03 — Malformed baseline-only comparison links show no feedback

- **Reproduce:** Open `/compare?left=not-a-run-id`. Also check a malformed candidate and a well-formed candidate-only link.
- **Expected:** Explain malformed IDs; permit a well-formed half-selection without showing an invalid-ID message. Do not evaluate a comparison from malformed input.
- **Observed:** No alert for the malformed baseline-only link, while candidate presence alone drove the legacy instruction.
- **Evidence:** Baseline Chromium failed waiting for the alert; patched checks verify both malformed sides and a valid partial link.
- **Release impact / remediation:** Recoverable ambiguity, not a false fix. Validate each supplied ID independently.

## FL-T04-04 — A valid long title breaks document reflow

- **Reproduce:** Save a template with a single unbroken 110-character title, open Scenario Details and Run Details, and resize the console to 320, 768, 1280 or 1920 CSS px in either theme.
- **Expected:** Author text wraps; viewport-wide horizontal scrolling is unnecessary. Evidence tables may scroll in their own region.
- **Observed:** At 320px the Scenario Details document measured 2,943px and Run Details measured 1,628px. Both routes failed at all four widths in both themes (16/96 sampled cells).
- **Evidence:** [Scenario screenshot](./04-test-artifacts/FL-T04-04-scenario-overflow.png), [run screenshot](./04-test-artifacts/FL-T04-04-run-overflow.png) and [before/after](./04-test-artifacts/responsive-axe-before.json) · [candidate](./04-test-artifacts/responsive-axe-after.json). The candidate passed 96/96 document-width checks.
- **Release impact / remediation:** Core evidence and editing controls can move off-screen. Wrap unbroken text in the shared heading and description rather than clipping it or rejecting it at admission.

## FL-T04-05 — Keyboard focus drops when cancellation removes its control

- **Reproduce:** Start a long response hold, reload the active monitor, keyboard-activate **Cancel run**, and wait for the terminal result.
- **Expected:** Focus moves to the terminal heading if the Cancel control held focus and removal otherwise leaves focus on the document. If the user has moved focus, leave it alone.
- **Observed:** The correct `EXECUTION_ERROR / CANCELLED` result appeared and the live region updated, but its heading remained unfocused.
- **Evidence:** [Before screenshot](./04-test-artifacts/FL-T04-05-cancel-focus.png); the original keyboard focus assertion failed as inactive and was retained. The focused Chromium rerun passed after the patch; the final suite also passed.
- **Release impact / remediation:** Keyboard users lose context on a planned cancellation path. Focus the outcome only when a focused Cancel control initiated that transition and focus would otherwise be lost.

## FL-T04-06 — Settings does not expose browser installation state

- **Reproduce:** Open Settings on the verified installation. Review the same-origin `GET /api/v1/capabilities` response and its browser installation test.
- **Expected:** Approved plan §2 calls for browser/install status alongside bundled target policy.
- **Observed:** Settings displays capture/retention, appearance and target policy only. The API reports Chromium availability, but the browser UI does not display it. During provisioning the API correctly reported not installed before the download was finished.
- **Evidence:** [Plan §2](../docs/02-plan.md), [Settings implementation](../apps/web/src/features/feature-pages.tsx) and the initial integration error in the [execution record](./04-test.md).
- **Release impact / remediation:** A first-time user can’t check the dependency from Settings before attempting a run. Decide in Review whether the setup guide and API are acceptable for the fixture-only release or authorize the planned read-only UI. No new feature implemented during Test.

## FL-T04-07 — The planned permanent run deletion operation is not implemented

- **Reproduce:** Open a completed run, then Settings. The available operation is removal of optional diagnostics; compare the planned REST routes with the actual server routes.
- **Expected:** Plan §§6–7 includes deletion of a terminal run manifest/evidence without deleting revisions.
- **Observed:** Cleanup preserves terminal records and comparison proof, as the M6 storage guide explicitly documents. There is no in-app permanent deletion or corresponding admitted API method.
- **Evidence:** [Approved plan](../docs/02-plan.md), [implemented API](../apps/local/src/api/server.ts), and [M6 storage and recovery policy](../docs/03-local-storage.md).
- **Release impact / remediation:** Users cannot permanently delete an individual result or free history capacity from the console. This does not invalidate retention or archival tests. Reconcile the plan against the explicit M6 restriction and decide whether to defer or authorize separate design work; do not introduce destructive history deletion during Test.
