# FaultLab — model-selection record

“Not found” means no explicit decision or confirmation was found in the reviewed material. Runtime labels come from the [turn table](./turns.md), not from human attribution. Retrospective context describes what the configuration was used for, not why it was originally selected. Sol = `gpt-6.2-sol`; Astra = `gpt-6.3-astra`. Runtime mode was `default` except for the primary Stage 2 turn (`plan`).

| Stage | Observed model / effort | Contemporaneous rationale | Human confirmation | Retrospective context (not a selection decision) |
| --- | --- | --- | --- | --- |
| [1 Understand](../01-understand.md) | Sol high | Not found | Sol High, Agent; confirmed in the later Stage 2 prompt | Research and comparison, not hands-on benchmarks. |
| [2 Plan](../02-plan.md) | Sol high, primary and two delegated turns | Not found | Not found for Stage 2; its prompt confirmed Stage 1 only | Architecture, acceptance gates and independent plan review. |
| 3 Build ([M1](../03-build-m1.md)–[M7](../03-build-m7.md)) | Astra xhigh: M1 and M6.5; Astra high: M3; Sol high: M2, M4, M5, M6 and M7; Sol medium: collector setup | Not found | Not found | Astra-labeled turns covered browser feasibility, the scenario engine and confinement. Sol-labeled turns covered other milestones and collector setup. |
| [4 Test](../04-test.md) | Sol high | Not found | Not found | Windows regression execution and bounded defect fixes. |
| [5 Review](../05-review.md) | Astra xhigh, two primary turns and delegated cross-check | Not found | Not found | Independent review, remediation and release verification. |
| [6 Document](../06-document.md) | Sol medium | Not found; explicitly unavailable in the stage record | Not found | Documentation, publication audit and clean same-host setup. |
| [7 Ship](../07-ship.md) | Sol high | Ship prompt and stage evidence: Sol High provided appropriate depth for release engineering and publication verification without requiring Astra-level architectural analysis. | Sol High, Agent; explicit in Ship prompt | No retrospective rationale needed. |
| [8 Automate](../08-automate.md) | Sol high | The stage record says the settings were inherited without switching or delegation, and documents their fit for CI diagnosis and release verification. It does not identify who originally selected them. | Not found | No retrospective rationale needed. |
| [Post-stage audit and publication](../final-audit.md) | Astra xhigh for stabilization; Sol medium for publication | Not found for either turn | Not found | Audit investigated failed gates; publication recovered evidence and verified public contents. Neither is a lifecycle stage. |
