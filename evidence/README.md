# Build with Codex evidence index

**Start here:** [Judge summary](../docs/submission-summary.md) · [Final audit and outstanding limitations](final-audit.md) · [Public walkthrough](../README.md#try-the-broken-to-fixed-demo) · [Reviewed comparison](05-review-artifacts/comparison.png) · [Ship verification](07-ship.md) · [Documentation evidence](06-document.md).

The [challenge log](../docs/challenge-log.md) records objectives, authorizations and decisions. The corrected pack includes the [session summary](submission/README.md), [manifest](submission/manifest.json), [conversation appendix](submission/conversation.md), [per-turn table](submission/turns.md), [model-selection record](submission/model-selection.md) and [cutoff and limitations](submission/completeness.md). The [collection guide](collection.md) explains how to regenerate locally.

| Stage | Decision, contribution and proof |
| --- | --- |
| Understand | [Research](../docs/01-understand.md) and [evidence](01-understand.md): Codex tested the proposed differentiation against adjacent tools; human approved a conditional direction. |
| Plan | [Technical plan](../docs/02-plan.md) and [evidence](02-plan.md): contract, gates and fixture-only fallback; delegated review clarified controls and handoffs. |
| Build M1–M3 | [M1 browser feasibility](03-build-m1.md), [M2 console/contracts](03-build-m2.md) and [M3 runner](03-build-m3.md): real Chromium and guardian, shell screenshots, four confirmed fault modes, negative controls. |
| Build M4–M6 | [M4 builder/monitor](03-build-m4.md), [M5 proof/comparison](03-build-m5.md), [M6 persistence](03-build-m6.md): lab workflow, checkpoint PNGs, immutable replay and recovery, with milestone-specific commands and commits. |
| Build M6.5 | [Self-contained NO-GO record](03-build-m6.5.md): alternate confinement experiments did not establish a supported boundary. Experimental refs are local-only and not needed to read the evidence or run the release. |
| Build M7 | [Guided release verification](03-build-m7.md): real bundled React variants, [playground](m7-screenshots/demo-playground.png), actual repeats and accessibility checks. |
| Test | [Report](../docs/04-test.md), [matrix](04-test-matrix.md) and [defects](04-test-defects.md): failure reproduction, fixes, measured reruns, and uncompleted human gates. |
| Review | [Review](../docs/05-review.md), [findings](05-review-findings.md) and [execution](05-review.md): rejected initial candidate, corrected faults, final proof at `c0d25cf`. Both primary turns and the bounded delegated cross-check are in the recovered record. |
| Document | [Decision](../docs/06-document.md), [execution](06-document.md) and [audit](../docs/publication-audit.md): Stage 5 approval, clean same-host setup, documentation verification and publication holds. |
| Ship | [Release record](../docs/07-ship.md) and [execution evidence](07-ship.md): approvals, clean Windows validation, publication audit and distribution. |
| Automate | [Workflow and release-verification guide](../docs/08-automate.md) and [execution evidence](08-automate.md): Windows CI, read-only checks of the public ZIP, and a reusable maintenance skill. |

## Interpreting the record

A recovered runtime model/effort/mode label is **telemetry**, not human confirmation. Use stage records for model-selection rationale where explicitly available; do not infer it from the model identifier, tool count or workload. Logged token totals include replayed/cached input and are not billable totals or counts of unique words; cached and reasoning counters are breakdowns, not amounts to add. Completed active duration is not wall-clock elapsed time, and parallel turns can overlap. No synthetic telemetry replaces missing data.

Full transcripts and private extracts stay outside public Git. Regeneration uses the fixed submission cutoff; later or in-progress work is not silently added. Historical counts and unsuccessful attempts stay attached to their original candidate.

## v0.2.0 local iteration

These records are outside the frozen v0.1.0 submission snapshot: [feasibility](v0.2.0-feasibility.md), [developer adapter MVP](v0.2.0-adapter-mvp.md), [M3 visual integration](v0.2.0-visual-integration.md), [M4 onboarding](v0.2.0-m4-onboarding.md), and [M5 TicketDesk validation](v0.2.0-m5-ticketdesk.md).

[TicketDesk compatibility and TD-001 replay](v0.2.0-ticketdesk-replay.md) records the separate follow-up, including confirmed failure, fix, replay, missing fault and denial controls.

[M6 Detailed Guided Experience](v0.2.0-m6-guided-experience.md) records the optional chapter tour, draft preservation, TicketDesk guidance, screenshots and Windows regression results.
