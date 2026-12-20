# User guide

1. [Start FaultLab](installation.md) and open its loopback URL. On your first visit, choose the bundled demo tour or the [developer adapter tour](developer-adapter.md). Skip or finish to dismiss the welcome screen; use **Tour** in the top bar to restart. The tour does not save or execute a scenario. An empty history is normal.
2. From **Dashboard → Start guided demo**, choose **Product catalogue**, **User profile**, or **Analytics dashboard**. Explore both fixture variants: Broken can leave a spinner, show a misleading empty state, or omit slow-state feedback; Fixed gives specific feedback, recovery or progress. Both use the same synthetic data and shared selectors. The playground preview is not execution evidence.
3. Load one of the four templates (catalogue 503, catalogue abort, invalid profile, slow analytics), or use **Scenario Builder** to start a new draft.
4. Choose the bundled application and the failure to simulate: an HTTP error, abort, delay (100–5,000 ms), or JSON/plain-text override (up to 16 KiB UTF-8). **Basic** uses the template or draft settings. Open **Advanced** to change the exact GET endpoint, expected fault count (1–5), or check timing and matching. Switching views does not change those settings.
5. Order 1–20 steps. Use supported role/name or test ID locators, clicks or fills, and visible, not visible or normalized text equality assertions. Include at least one required assertion. Put meaningful user-facing checks after the request-triggering action and use synthetic inputs only.
6. Choose **Run scenario**. The draft is saved as an immutable revision and admitted to a fresh Chromium run. The monitor shows progress and offers cancellation; reconnect never starts another run.
7. Open the result's **Evidence Explorer**. Inspect expected/matched/confirmed counts, ordered steps, request lifecycle, timeline, console and any screenshot. A 503 is an HTTP response; an abort is a transport failure without a response. Configuration and matching are not proof. Screenshots show labeled checkpoints, not the precise instant of the network event.
8. In **Revision**, choose **Fixed** as **Replay variant**, then **Replay revision**. Or replay an original revision from **Test Runs** or a selected revision in **Scenario Library**. Changing the variant or build label does not edit the contract.
9. Choose **Compare with source run**, or select a baseline and candidate in **Comparison**. Check revision identity, equivalent confirmed fault conditions and relevant assertions. Save the verified pair if offered; saving does not rerun Chromium. Different screenshots may show different steps; read their checkpoint labels.
10. In **Scenario Library**, edit to append a revision, browse revision history, duplicate the selected revision or archive/restore a scenario. Archiving preserves history. **Test Runs** lets you reopen earlier reports; there is no permanent per-run deletion.
11. In Evidence Explorer or Comparison, choose **Export run JSON** or **Export comparison JSON**. Free-form labels, authored input and binary images are excluded; step IDs are aliased. IDs, timestamps, proof and screenshot metadata can remain. Review before sharing.
12. In **Settings**, configure diagnostics/retention or clear completed-run diagnostics. The defaults expire optional data at 30 days, 50 runs or 250 MiB, whichever limit is reached first. Active runs and critical proof, manifests, revisions and saved pairs are kept. See [Storage and recovery](03-local-storage.md).

## Verdict examples

| Verdict | Meaning in the lab |
| --- | --- |
| **PASSED** | Fixed catalogue confirms the 503 and both required recovery checks pass: service-unavailable text and a visible **Try again**. |
| **FAILED** | Broken catalogue confirms the 503, but required feedback is missing. The suffix after the failed assertion is skipped. |
| **INCONCLUSIVE** | A wrong pathname produces no confirmed match even though a recovery assertion passes. |
| **EXECUTION ERROR** | The run is cancelled, interrupted, crashes, times out, or has extra matches or incomplete proof. A passing assertion cannot override the error. |

A verified fix is a FAILED → PASSED comparison on the same revision with comparable proof and changed fixture variant. It covers only those observations and assertions; it is not a general resilience or causality claim.
