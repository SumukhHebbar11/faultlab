# Stage 4 — human usability pilot

**Status: pending.** No participants were recruited or observed during Stage 4. Browser automation and Codex are not participants and do not count toward the target.

## Design and success threshold

Recruit four first-time frontend developers (or frontend-focused QA engineers, if documented). Exclude anyone who worked on FaultLab or has already seen its guided workflow. Invite and schedule separately with human authorization. Run one participant at a time on the bundled-fixture Windows 11 candidate, with an isolated empty data directory and a fresh console browser profile per participant. Use only synthetic data. Record the tested commit, browser version, input method, theme, and any accessibility accommodations without identifying the participant.

Preflight installation and launch before the clock: use the pinned setup in the [storage guide](./03-local-storage.md), verify application startup and browser availability locally without seeding a scenario or run into a participant's store, and open the Dashboard. Record setup time and difficulties separately; the ten-minute criterion starts after setup. If setup fails, record it as a setup incident rather than quietly replacing the attempt.

**Read verbatim:** “Using FaultLab's bundled Product catalogue, check what happens when the service returns HTTP 503. Create or load and save an editable scenario, run it against Broken, identify the failed check and where the app proves that the 503 occurred, then replay the same saved scenario against Fixed. Show whether the fix is verified and tell me what the result does and doesn’t prove.”

Start the timer when the instruction is complete and the participant begins. Stop when the participant shows all of the following (or at ten minutes):

1. An authored or template-based saved contract with the bundled catalogue, exact GET rule and 503.
2. Broken **FAILED**, a specific failed required assertion, and observed HTTP 503 proof (not simply configuration).
3. Fixed **PASSED** on the same revision ID and digest, with the fault confirmed in both runs and a verified comparison. The facilitator independently verifies revision identity from the two run details; the participant need not read the digest aloud.

The target is **at least 3 of 4 unassisted completions in ≤10:00 after setup**. The participant can use in-app guidance and available assistive technology. The facilitator may repeat the task verbatim, but may not locate controls, interpret evidence or suggest steps during the timed period. If asked for substantive help, log the timestamp and unmet step; continue as assisted for diagnosis and report it as not meeting the gate. Distinguish a participant withdrawal or tool outage from an unassisted failure and report the actual denominator before deciding whether to reschedule.

## Record and debrief

| Participant | First time confirmed? | Setup time / issues | Elapsed | Failure + assertion + observed 503 | Fixed same revision + comparison | Unassisted? | Result / blocker |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | Pending | — | — | — | — | — | Pending |
| P2 | Pending | — | — | — | — | — | Pending |
| P3 | Pending | — | — | — | — | — | Pending |
| P4 | Pending | — | — | — | — | — | Pending |

Ask: “What made you trust the result?”, “Where did you hesitate?”, and “What would you change?” Record hesitations, navigation paths, number of unintended actions, and disagreement between displayed and actual evidence. Obtain consent before capturing any screens or audio; collect only de-identified research notes and reviewed synthetic application evidence. Do not record credentials or publish participant details. Publish the observed numerator and denominator, times, assisted attempts and device/accessibility limitations; connect recurring friction to the [defect register](../evidence/04-test-defects.md).
