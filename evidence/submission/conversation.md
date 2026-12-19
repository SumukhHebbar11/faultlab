# FaultLab — sanitized conversation appendix

One entry per in-scope turn, keyed to the [turn table](./turns.md). These are selected reviewed excerpts and summaries, not full transcripts. Quotation marks denote extracts; unquoted text is a reviewed summary. Repeated instructions, unrelated material, private paths, tool payloads and internal reasoning are not reproduced. Delegated assignments are not human prompts.

## 1a6f6b8d236faf69 / 1 — Stage 1 — Understand

- **User prompt:** “Act as a senior frontend engineer, software testing specialist, product researcher and demanding technical advisor.”
- **Assistant reply:** “Frontend failure handling is worth testing, but fault injection alone is not a product differentiator.”

## 1a6f6b8d236faf69 / 2 — Stage 2 — Plan

- **User prompt:** “Read the existing Stage 1 research and evidence documents. Stage 1 has received human approval to proceed conditionally.”
- **Assistant reply:** “If user-target confinement cannot be verified, keep the release bundled-demo-only.”

## a2f93eb9050cd79d / 1 — Stage 2 — delegated review

- **Delegated assignment:** No direct human prompt for this delegated turn. The retained assignment payload is unavailable as readable text; the parent’s planning turn and reviewer reply establish its scope.
- **Delegated reply:** “Define the healthy no-fault control as a fixture baseline outside the canonical scenario verdict, and add a distinct missing-match scenario that must return `INCONCLUSIVE` even when its UI assertions pass.”

## a2f93eb9050cd79d / 2 — Stage 2 — delegated re-review

- **Delegated assignment:** No direct human prompt for this delegated turn. The retained assignment payload is unavailable as readable text; the reply identifies the revised plan as the review subject.
- **Delegated reply:** “No remaining plan blockers; Stage 3 remains gated on human authorization.”

## d835beee914790dd / 1 — Stage 3 — Build M1

- **User prompt:** “Stage 2 has received human approval. You are authorized to begin Stage 3, but exclusively Milestone 1: Browser Execution Feasibility and Security.”
- **Assistant reply:** “Independent network confinement remains unverified, so user-supplied URLs are disabled.”

## d835beee914790dd / 2 — Stage 3 — Evidence collection

- **User prompt:** Before proceeding with M2, establish a persistent Codex evidence collection system for FaultLab.
- **Assistant reply:** “Recovered **3 FaultLab-only Codex sessions covering 5 completed turns** and established a reusable local collector. No application functionality changed, and M2 has not started.”

## 2a113603bc7324a8 / 1 — Stage 3 — Build M2

- **User prompt:** M1 has received human approval with the bundled-demo-only security restriction.
- **Assistant reply:** M3 was not started. User-supplied target URLs remain disabled, and the M1 runner and security gates are unchanged.

## 71194bc5b6596f6e / 1 — Stage 3 — Build M3

- **User prompt:** M3: scenario execution, verified fault semantics and verdicts against the bundled fixture.
- **Assistant reply:** M3 closed with a CONDITIONAL GO for M4, bundled demo only; independent Chromium egress confinement remained unverified.

## 09efce53ce9f4d25 / 1 — Stage 3 — Build M4

- **User prompt:** M4: visual scenario builder, local REST and live execution monitor; bundled demo only.
- **Assistant reply:** M4 was verified on Windows 11 and recommended a conditional go for bundled-demo-only M5.

## 5ebac9a886dd113d / 1 — Stage 3 — Build M5

- **User prompt:** M5: capture actual browser evidence, inspect it, and verify fixes using the same scenario revision and the bundled fixture.
- **Assistant reply:** Windows 11 demonstrated a confirmed HTTP 503 under both variants, with the required assertion changing from failed to passed on the identical revision. M6 required separate human authorization.

## ef9f8d9c96ec5b22 / 1 — Stage 3 — Build M6

- **User prompt:** M6: scenario library, durable local persistence, retention and recovery. Recover M5 and keep execution bundled-fixture-only.
- **Assistant reply:** On Windows 11 the same revision survived restarts and verified a failed-to-passed fix with 1/1 confirmed 503 on each run. An interrupted run did not resume. No M7 work or publication.

## ea414038d853fb59 / 1 — Stage 3 — Build M6.5

- **User prompt:** Authorize a time-boxed Windows confinement investigation without enabling user application targets.
- **Assistant reply:** NO-GO for developer-owned applications. Existing HTTP admission was not independent socket confinement; the native candidate did not render Chromium.

## b4de8876868b3686 / 1 — Stage 3 — Build M7

- **User prompt:** Accept the M6.5 NO-GO, recover the completed session, and build M7 for bundled fixtures only.
- **Assistant reply:** The Windows 11 demo-only Build gate passed after a targeted missing-fault harness correction. Stage 4 required human approval.

## 58259fe2f4c226e2 / 1 — Stage 4 — Test

- **User prompt:** Test the approved bundled-fixture M7 baseline, recover M7 and keep the work local.
- **Assistant reply:** Conditional GO for Review after five fixes. Browser installation status and individual history deletion remained open; no human usability result was inferred.

## c8a21d9ede26b06d / 1 — Stage 5 — Independent review and focused remediation

- **User prompt:** Verify the Stage 4 tip, independently review the fixture-only system before making bounded corrections, then run the release regressions locally.
- **Assistant reply:** Initial findings were preserved before changes. Malformed links, contradictory evidence, checkpoint attribution, browser cache selection, variant comparisons and stale navigation received focused corrections. Final suite pending at the turn boundary.

## c8a21d9ede26b06d / 2 — Stage 5 — Final remediation and release verification

- **User prompt:** Continue the independent Stage 5 review.
- **Assistant reply:** Corrected all five high-priority findings. Conditional GO for bundled-only documentation after approval. Deferred individual deletion and cleanup of profiles abandoned by abrupt controller loss. Developer targets remain NO-GO.

## fd43945748a32c97 / 1 — Stage 5 — bounded plan cross-check

- **Delegated assignment:** Review the proposed safeguards for evidence, browser installation and navigation without editing files or running tests.
- **Delegated reply:** Keep errors and interrupted data readable, validate passing observations and final checkpoint identity, resolve the cache in the controller and detach unmounted requests.

## 62f3d5335b7593e9 / 1 — Stage 6 — Document

- **User prompt:** Stage 5 — Review has received human approval. Proceed exclusively with Stage 6.
- **Assistant reply:** Documented the bundled-only workflow and publication holds. Clean setup and the focused Chromium release suite passed on the existing Windows host; nothing was published.

## 1e19b30187aae39c / 1 — Stage 7 — Ship

- **User prompt:** “Execute Stage 7 — Ship for FaultLab, following AGENTS.md and the approved project plan.” The user approved public publication, MIT, and Sol High in Agent mode, and asked for clean validation and a runnable source release.
- **Assistant reply:** “**CONDITIONAL GO — FaultLab v0.1.0 shipped for bundled fixtures on Windows 11 x64.**” The reply reported clean validation, a verified source ZIP and checksum, and no independent-machine, Narrator or pilot result.

## 03d024806add689c / 1 — Stage 8 — Automate

- **User prompt:** “Execute Stage 8 — Automate for FaultLab. Follow AGENTS.md, the approved plan and the published v0.1.0 release.” The user requested Windows CI, read-only release validation and a reusable maintenance skill, without weakening controls.
- **Assistant reply:** “FaultLab’s automation is implemented, pushed to `main`, and exercised on GitHub Actions.” The response said the hosted browser gate was not green, retained the separate 18/19 local browser result, and reported the unchanged release.

## 7d7e2033b1ca4eeb / 1 — Post-Stage 8 — Stabilization and submission audit

- **User prompt:** “Perform the final stabilization and competition submission-readiness audit for FaultLab.” The user requested crash-cleanup and hosted CI investigation, verification of all eight stages, and a judge-facing summary without form submission.
- **Assistant reply:** “FaultLab is ready to present as a **bundled-fixture-only Windows 11 resilience lab**, with two outstanding reliability limitations.” The reply retained both release ZIP verification results, the hosted Windows incompatibility, and unverified human checks.

## 657c2f6edd0159ee / 1 — Post-Stage 8 — Authorized audit publication

- **User prompt:** “I explicitly authorize publishing the reviewed test corrections, final audit, documentation and sanitized evidence to GitHub main.” The user required preservation of v0.1.0 and all failed verification results, with no new release or competition submission.
- **Assistant reply:** Published the audit and evidence to GitHub main at `74a7239`. The assistant reported that the post-audit finalizer did not report success, the audit was recovered separately, and the hosted run was still in progress at the last check. No new release or competition submission.
