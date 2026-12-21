# User guide

**Local v0.2.0 candidate.** The published v0.1.0 has no tours or adapter and uses the earlier verdict rule. For that version start at the dashboard and explicitly check the [timing of assertions](#what-a-pass-proves).

1. [Start FaultLab](installation.md) and open its loopback URL. Choose **Quick Tour** (bundled demo or [developer adapter](developer-adapter.md)), **Detailed Tour**, or **Explore independently**. Reopen with **Help**. A tour never saves, edits or runs a test. When opened from an editor or comparison, Finish, Skip, Escape and browser Back return to your work, including Basic/Advanced mode, imported reports and selections. This is in-memory restoration, not autosave: export or save before reloading or leaving normally.
2. From **Dashboard → Start guided demo**, choose **Product catalogue**, **User profile**, or **Analytics dashboard**. Explore both fixture variants: Broken can leave a spinner, show a misleading empty state, or omit slow-state feedback; Fixed gives specific feedback, recovery or progress. Both use the same synthetic data and shared selectors. The playground preview is not execution evidence.
3. Load one of the four templates (catalogue 503, catalogue abort, invalid profile, slow analytics), or use **Scenario Builder** to start with the synthetic regression fixture. When changing examples, **Load starter** replaces the draft with compatible defaults and keeps the run variant. **Keep my settings** switches the example and endpoint only: check your fault, count, locators and expected text yourself. **Cancel switch** leaves the draft alone. Save and Run wait for your choice.
4. Choose the bundled application and the failure to simulate: an HTTP error, abort, delay (100–5,000 ms), or JSON/plain-text override (up to 16 KiB UTF-8). **Basic** uses the template or draft settings. Open **Advanced** to change the exact GET endpoint, expected fault count (1–5), or check timing and matching. Switching views does not change those settings.
5. Order 1–20 steps. Use supported role/name or test ID locators, clicks or fills, and visible, not visible or normalized text equality assertions. Include at least one required assertion. Put meaningful user-facing checks after the request-triggering action and use synthetic inputs only.
6. Choose **Run scenario**. The draft is saved as an immutable revision and admitted to a fresh Chromium run. The monitor shows progress and offers cancellation; reconnect never starts another run.
7. Open the result's **Evidence Explorer**. Inspect expected/matched/confirmed counts, ordered steps, request lifecycle, timeline, console and any screenshot. A 503 is an HTTP response; an abort is a transport failure without a response. Configuration and matching are not proof. Screenshots show labeled checkpoints, not the precise instant of the network event.
8. In **Revision**, choose **Fixed** as **Replay variant**, then **Replay revision**. Or replay an original revision from **Test Runs** or a selected revision in **Scenario Library**. Changing the variant or build label does not edit the contract.
9. Choose **Compare with source run**, or select a baseline and candidate in **Comparison**. Check revision identity, equivalent confirmed fault conditions and relevant assertions. Save the verified pair if offered; saving does not rerun Chromium. Different screenshots may show different steps; read their checkpoint labels.
10. In **Scenario Library**, edit to append a revision, browse revision history, duplicate the selected revision or archive/restore a scenario. Archiving preserves history. **Evidence Explorer** and **Comparison** list completed runs from the latest 1,000 records only. Use **Test Runs → Older runs** or search there for older entries. Select **Use as baseline** and **Use as candidate**, then **Compare selected runs**. There is no permanent per-run deletion.
11. In Evidence Explorer or Comparison, choose **Export run JSON** or **Export comparison JSON**. Free-form labels, authored input and binary images are excluded; step IDs are aliased. IDs, timestamps, proof and screenshot metadata can remain. Review before sharing.
12. In **Settings**, configure diagnostics/retention or clear completed-run diagnostics. The defaults expire optional data at 30 days, 50 runs or 250 MiB, whichever limit is reached first. Active runs and critical proof, manifests, revisions and saved pairs are kept. See [Storage and recovery](03-local-storage.md).

## Verdict examples

| Verdict | Meaning in the lab |
| --- | --- |
| **PASSED** | Fixed catalogue confirms the 503 and both required recovery checks pass: service-unavailable text and a visible **Try again**. |
| **FAILED** | Broken catalogue confirms the 503, but required feedback is missing. The suffix after the failed assertion is skipped. |
| **INCONCLUSIVE** | Too few faults were confirmed, or all required checks passed but none was a positive post-fault check. |
| **EXECUTION ERROR** | The run is cancelled, interrupted, crashes, times out, or has extra matches or incomplete proof. A passing assertion cannot override the error. |

## What a pass proves

**Check the response, not just the setup.** On Broken, “Load products is visible” → click Load products → completed 503 is **INCONCLUSIVE**, not PASSED. So is checking only that a misspelled spinner is absent. Instead, click Load products, require the specific service-unavailable message, then require **Try again** to be visible. That verifies the message and affordance, not that clicking Retry restores data.

- A **precondition** finishes before the first matched fault. A check during a delay can verify progress, not the final response. A click, a match, response headers or releasing a hold are not completion.
- A **post-fault** check starts its decisive DOM sample strictly after Chromium finishes **all** expected responses or reports the correlated abort. A check can start polling earlier. Equal or overlapping times do not qualify; controller timeline receipts use a different clock. See the **Assertions** and **Faults** tabs.
- Execution errors take priority. A missing match stays **INCONCLUSIVE** even if checks passed. With exact proof, a required failure still fails the contract and stops later steps. Otherwise **PASSED** requires at least one required, successful **Visible** or **Text equals** post-fault sample. A negative or optional check alone cannot qualify. For analytics require progress during the hold **and** the report afterward.
- **Timing is not causation.** An unrelated control might always be visible. Choose a specific state that distinguishes Broken from Fixed. The editor hint uses step order only; runtime evidence decides, including for a request triggered by opening a preview.

A verified fix requires a comparable FAILED → PASSED pair on the same revision with different fixture variants. The changed required check must itself be observed after completion or during a confirmed hold on each side, not just during setup. Historical passes retain their original verdicts and count in history but cannot establish a new verified comparison. Replay both sides to qualify.
