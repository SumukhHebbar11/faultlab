# FaultLab — independent competition readiness audit

**21 December 2026 · Windows 11 x64 · Judge-facing assessment: 77/100.** The score is for what an anonymous judge can inspect and run, not for an unpublished branch. [Audit record and commands](../evidence/v0.2.0-competition-audit.md) · [Fresh run data](../evidence/v0.2.0-competition-audit/observations.json) · [Public repository](https://github.com/SumukhHebbar11/faultlab) · [Release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0)

## 1. Executive summary

**FaultLab answers a good debugging question: did the fix work, or did the error simply stop happening?** I downloaded the actual release, verified it against Git, ran its console and independently reproduced the catalogue spinner. Chromium completed the same 503 on both builds. The second build showed the intended explanation and retry affordance. A separate no-match check on the candidate stayed inconclusive despite a passing assertion. That is a stronger demonstration than changing a response in a proxy and showing two screenshots.

The most important counterexample is also real. **The released app gave Broken a green PASSED with no check of what happened after the error.** I asked only whether the load button was visible, then clicked it. The assertion was over before the request matched. The runner correctly evaluated a weak contract; the product did not tell me I had proved nothing about recovery. This is a test-design hazard, not evidence of an invented 503.

| What a judge receives | What I verified | What not to claim |
|---|---|---|
| [v0.1.0](https://github.com/SumukhHebbar11/faultlab/tree/62130e043b629a77742dbaf4c903b4abcbc19a07), source ZIP, `62130e0` | Real bundled React examples, four fault modes, browser evidence, replay and comparison. Requires a local Windows build. | Hosted demo, turnkey binary, arbitrary site testing, or the new tours. |
| [Public main](https://github.com/SumukhHebbar11/faultlab/tree/37c71ad4030c80d8971e0382832714a226b9b5cc), `37c71ad` | 46 commits, corrected evidence, automation and crash-test changes. The latest hosted job failed. | A green hosted release gate or a published v0.2. |
| Local `2b5fd92`, 13 further commits | Quick and Detailed tours, Basic/Advanced, portable scenario exchange, separate developer-side adapter. A second repository reproduced TD-001. | That these capabilities are downloadable from main, that the controller can take URLs, or that a JSON report authenticates a run. |

**Product judgment:** useful today as a teaching lab, interview exercise or reproducible fixture review. A small Windows frontend/QA team could use the adapter for a narrow synthetic preview if it values sharing a readable failure contract. For most teams with an existing Playwright suite, I would write the test there. FaultLab currently asks the team to maintain a second integration with fewer supported behaviors. No measured adoption or time-saving evidence reverses that judgment.

## 2. Application walkthrough

I used new Playwright scripts against real compiled consoles, not test snapshots or mocked API responses. I started with a fresh store and browser context, then kept the onboarding preference for later sessions. The [release dashboard](../evidence/v0.2.0-competition-audit/published.png) goes straight to the demo. Everything below concerning Help, modes and Local Applications refers to the **local candidate**.

![First visit in the candidate: Quick Tour, Detailed Tour or independent exploration](../evidence/v0.2.0-competition-audit/welcome.png)

### A three-run demonstration for a judge

Use the [Windows setup](installation.md) and the public ZIP. These are separate positive and negative tests, not a claim that the missing-fault control is the same revision as the pair.

1. **Prove failure.** Dashboard → Start guided demo → Product catalogue → Load HTTP 503 template → Broken → Run scenario. Check completed HTTP 503 and compare expected feedback with “Loading…”.
2. **Prove the same test.** In Revision choose Fixed → Replay revision → Compare with source run. Check the identical revision ID and digest, completed 503 on each side, new feedback and visible Try again. Do not claim the click was tested.
3. **Prove restraint.** In a separate new scenario use the synthetic regression fixture. Leave Load as the first action, set the exact endpoint to `/never`, then change step 2 to Visible for test ID `load`. I ran this through Playwright on both the downloaded release and the candidate: the assertion passed, zero faults were confirmed, and both runs were INCONCLUSIVE.

Before trusting a green result, ask: **Which action triggered this request? When did the assertion run? What positive state replaced the failure?** If the requirement is recovery after retry, verify the click and eventual data separately under an explicit transient-failure contract. A label, a screenshot or a missing spinner is not sufficient.

### First visit and guidance

- **Dashboard:** clear first action and honest empty counts. “Start guided demo” opens the playground; it does not start Chromium. Later, the dashboard showed saved verified comparisons. A green run on Broken also appeared here without any distinction between a meaningful recovery test and a precondition.
- **Quick Tour:** completed both six-step paths. Demo: select → configure → expectations → execution → evidence → verification. Local: prepare → configure → steps → terminal → import → compare. They explain live pages but do not produce a result. The demo path can finish on an empty Comparison page; the novice must navigate back and perform the exercise.
- **Detailed Tour:** advanced through all 13; exercised chapter selection, Back, Restart, Skip, Escape, Finish and browser Back in separate paths. The focused heading and spotlight are useful. At 320×640 the [supporting GET chapter](../evidence/v0.2.0-competition-audit/narrow.png) fit without page overflow, but spotlit a closed disclosure. Users cannot try the underlying controls while the modal is open. Help reopens the choices; Explore independently survived reload.

| Chapter | What I saw and what it teaches or misses |
|---|---|
| 1 · What FaultLab tests | Demo picker establishes Broken vs Fixed. It does not establish a baseline. |
| 2 · Create a scenario | Loads the catalogue template rather than a blank form. Good starting point. |
| 3 · Basic and Advanced | Same draft, fewer visible controls; hidden settings remain active. |
| 4 · Four bundled-demo faults | Explains status, hold, abort and override while showing one configured example. |
| 5 · Browser actions and UI assertions | [Step editor spotlight](../evidence/v0.2.0-competition-audit/chapter.png). No locator discovery or check that a recovery assertion follows an action. |
| 6 · Run scenarios and read verdicts | Explains four outcomes; the tour does not run a test. |
| 7 · Network, console and screenshots | Opens the completed-run list, not actual proof. Empty for a new user. |
| 8 · Compare results and verify a fix | Correct unchanged-revision advice; no pair to inspect on first use. |
| 9 · Trusted local previews | Clear transition to file exchange, not a URL runner. |
| 10 · Supporting GET endpoints | Correct TicketDesk example; handler registration still requires code. |
| 11 · Export and run from your terminal | PowerShell handoff, not execution inside the console. |
| 12 · Import and compare adapter reports | Explains report identity and the absence of screenshots and logs. |
| 13 · Security boundaries and limitations | Accurate restrictions. Finish can lose the very editor state a user sought help with (H3). |

### Authoring, execution and history

| Screen / action | Independent observation |
|---|---|
| Demo Playground | Selected all three examples; expanded the broken implementation and React source. The examples explain the solution up front. Good for instruction, weaker as evidence of discovering an unknown bug. |
| Scenario Builder | Ran a renamed [Basic catalogue draft](../evidence/v0.2.0-competition-audit/basic.png), created Advanced scenarios, edited exact path, expected count, delay, locator and variant; added, removed and moved steps. A custom synthetic fill on `memo`, Load click and text check passed on Fixed. Switching mode retained values. Changing app did **not** adapt the steps. |
| Invalid input | Blank title and 99 ms hold blocked submission. Corrected the title and saved; corrected to 1,100 ms and ran. “Too small: expected number to be >=100” and the local project-ID regex expose validator jargon rather than a repair example. |
| Monitor | [Live initialization](../evidence/v0.2.0-competition-audit/monitor.png), progress, fault and terminal timeline worked. A second tab was refused during an active run. Cancel yielded execution error, not a test failure or success. “A run is active or previous cleanup could not be verified” mixes a routine wait with a potential safety problem. |
| Run Details / Evidence Explorer | Filtered failed assertions, jumped to the [failed checkpoint](../evidence/v0.2.0-competition-audit/checkpoint.png), returned to assertions, searched [Network](../evidence/v0.2.0-competition-audit/network.png), opened Faults and Console, exported run JSON. The catalogue fetch was HTTP 503, its document was masked, and the console error was `[redacted]`. The latter establishes an error occurred but gives little debugging help. |
| Comparison | Replayed Fixed from each source, exported comparisons and saved three. Selecting Fixed as baseline and Broken as candidate produced “Regression observed”; mixing catalogue HTTP and abort revisions yielded “Comparison inconclusive.” Different screenshot checkpoints were explicitly flagged. |
| Scenario Library | Saved, edited a second revision, selected the first and duplicated it; the copy carried the old title. Archived and restored the copy. Searched and reopened the edited scenario. No evidence the older revision was mutated. |
| Test Runs / Evidence list | Searched history, selected baseline and candidate and opened Comparison. The separate evidence list repeats much of history; imported results are not in either. An invalid run ID showed a recovery link, and a nonexistent route returned to Dashboard. |
| Settings / navigation | 31 days disabled Save; compact viewport and 29 days survived reload. Cancelled then separately confirmed clearing optional diagnostics in the isolated store. Screenshot reported removal; original FAILED and the verified pair survived. Switched theme; used compact Menu, Escape and navigation at 390 px. |
| Local Applications | Expanded setup, stock, custom and supporting-route instructions. Exported twice unchanged, executed both builds, reopened the scenario and imported real results. Malformed and 65,537-byte files were rejected. A wrong-project report was rejected with a warning that the previous result remained visible. The form and two file slots do not replace the required Node harness. |

## 3. Independent tests and counterexamples

### Bundled loop

Each row is **two fresh runs**, not projections of a single result. Each pair had equal revision UUID and digest, one expected/matched/confirmed fault per side, verified cleanup and `fixVerified`. Broken failed the required text check and skipped the next required check; Fixed passed both. Times are acceptance-to-finish milliseconds, not benchmarks. [Full IDs, observations, timestamps and proofs](../evidence/v0.2.0-competition-audit/observations.json).

| Source / fault | Digest prefix | Broken → Fixed observation | ms, B / F |
|---|---|---|---:|
| Published catalogue 503 | `c3671a3bd3` | Loading… → Products are temporarily unavailable. | 2,703 / 1,166 |
| Candidate catalogue 503 | `ebf33ecb52` | Same behavior, separately named contract | 2,716 / 1,208 |
| Catalogue abort | `9f6c898d5c` | No products found. → The connection was interrupted. No HTTP response. | 2,661 / 1,064 |
| Profile override | `0d4563cd8f` | No profile found. → The profile response could not be read. HTTP 200, JSON bytes verified. | 3,747 / 1,146 |
| Analytics hold | `f1309c2dbf` | Feedback hidden at final failed sample → Still loading analytics… then report heading. HTTP 200; measured holds about 1,112 / 1,111 ms. | 2,783 / 4,083 |

![Published comparison: changed assertion, completed HTTP 503 on both sides and differing checkpoint warning](../evidence/v0.2.0-competition-audit/published-delta.png)

The analytics check was not just a late success: on Fixed, headers were ready at 1,170 ms, the slow-state assertion passed at 1,447 ms, release occurred at 2,281 ms and the report was visible at 2,305 ms. These are worker-clock events. Do not subtract them from controller timeline receipts.

### Negative tests that matter

1. **True negative:** changed the synthetic rule to `/never`, clicked Load, checked the existing load control was visible. One passing check, 0/1 faults, [INCONCLUSIVE](../evidence/v0.2.0-competition-audit/missing.png). Cancellation and a missing action separately produced `CANCELLED` and `ACTION_FAILED`. No missing-fault pass observed.
2. **False reassurance, published:** in a separate catalogue 503 diagnostic, make “Load products is visible” the sole required assertion **before** the Load products click. It passed at 817.8 ms; match at 846.2; 503 finished at 852.5. [Broken: PASSED](../evidence/v0.2.0-competition-audit/precondition.png). There was no observation of recovery. This was not an edit of the paired replay.
3. **False reassurance, candidate:** an absent `nonexistent-spinner` satisfied Not visible at 818.4 ms, followed by the click, match at 1,958.7 and completed 503 at 1,966.3. [Broken: PASSED](../evidence/v0.2.0-competition-audit/weak.png). This combines a mistyped locator with the ordering problem. Even a post-click absence can be sampled before UI settlement. Absence and preconditions are legitimate checks; neither alone establishes recovery.
4. **Stale defaults:** New scenario → change only Bundled example from Synthetic regression fixture to Product catalogue → Run. Endpoint changed, but the form still targeted “Load” and `recovery`. Real button: “Load products”. No match, action deadline, execution error. The schema cannot distinguish a syntactically valid locator from a wrong one.
5. **State loss:** Local Applications → enter `audit-unsaved`, Advanced, count 4 → Help → Detailed → Next through chapter 13 → Finish. [Before](../evidence/v0.2.0-competition-audit/tour-before.png) / [after](../evidence/v0.2.0-competition-audit/tour-after.png): Basic, `synthetic-stock`. Also opened the real TicketDesk scenario and both results; finishing on the local chapter lost both slots. Skipping from chapter 1 restored them. In the catalogue-503 template, rename → Detailed → chapter 2 → Skip also restored the *default*, not the edit. The plain new builder returned correctly after a full tour. Normal navigation away/back and reload also lost unsaved state; reload persistence was never promised. Files on disk survived.

### TicketDesk: does it work beyond the demo?

**Yes, under a much narrower contract than “test my app.”** I found the sibling Git repository, extracted `11a3d5b` and `f787b4a` separately, installed, typechecked and built both. The diff changes the list client's non-OK handling, regression tests and README; no server, seed or UI substitution. I used native loopback previews for startup and a separate, independently written adapter driver for fault execution. I did not point the controller at a URL. [Method, identities and controls](../evidence/v0.2.0-competition-audit.md#ticketdesk-reproduction).

| Check | Actual observation |
|---|---|
| Native startup on both | Stats, tickets and TD-1042 detail all HTTP 200. Visible list, total 15, selected TD-1042. Guarded healthy baselines also passed four checks each. |
| Original TD-001 | One completed empty HTTP 503 for the list, 333.8 ms worker time; only stats reached the normal handler. **FAILED**: required `ticket-list-error` absent. Retry was skipped, not independently failed. Separate witness saw empty state and absence of both controls. |
| Corrected, same bytes/config | Completed 503 at 286.1 ms. **PASSED**: banner and exact Retry button visible. This does **not** prove Retry works or that data returns after clicking it. |
| Missing fault | Fixed, separate unrequested rule; all four startup checks passed, 0 matched, 0 confirmed, `INCONCLUSIVE / MISSING_FAULT`. |
| Unapproved dependencies | Original baseline without stats, then without detail registrations: each `EXECUTION_ERROR / POLICY_DENIED`, no proof. |
| Different response profile | Original, default JSON: 1 match, 0 confirmed, `FAULT_PROOF_FAILED`. Not included in the pair. A received status without completion was insufficient. |

![Fresh TicketDesk reports imported in the candidate; same execution digest, distinct builds, reported failure then pass](../evidence/v0.2.0-competition-audit/tdpair.png)

The [original 718-byte file](../evidence/v0.2.0-m5-ticketdesk/td-001-scenario.json) and the pre-existing empty-response setting were pinned before judging either build. No weakened assertion, retry, target edit or automatic response fallback. The independently generated build and execution digests matched the [prior replay](../evidence/v0.2.0-ticketdesk-replay.md). These checks reproduce a **known, documented synthetic defect**, not blind discovery or a customer success story.

The integration used the entire 16-supporting-GET allowance (stats and 15 IDs), static build inventory and seeded middleware. Primary query values are ignored, supporting queries denied. No live backend, auth, HMR or general egress guarantee. A project adding more IDs or dynamic dependencies may hit the ceiling. TicketDesk has no configured Git remote here. A judge cannot reproduce this pair from public FaultLab alone.

The [stock handoff](../evidence/v0.2.0-competition-audit/stock.png) is more portable: unchanged browser export, Broken exit 1 and Fixed exit 0, both completed 503, identical execution ID and distinct builds. Fill, click and visibility succeeded; text failed then passed. Rendered text was redacted. The default stock fixture digest was null, so identical handler state is **not** established by those hashes.

## 4. Technical assessment

**What I would trust:** the reviewed template runs on this host. **What I would not infer:** that arbitrary contracts measure resilience, that all failures are reproducible, or that the worker is a network sandbox.

| Area | Evidence and judgment |
|---|---|
| React / TypeScript | [Strict compiler options](../tsconfig.json), [route boundaries](../apps/web/src/app/router.tsx), [shared schemas](../packages/contracts/src/scenario.ts) and separate controller/fixture are sound choices. The console imports contracts directly, not the browser worker. Separate drafts and a shared step editor reduce duplication, but mode, routing and editor lifetime interact in ways the tests miss. |
| Draft restoration | [Tour snapshot](../apps/web/src/app/tour-editor.ts) reads the saved history key in a state initializer. [Shell](../apps/web/src/app/shell.tsx) goes back one entry. [Local Applications](../apps/web/src/features/local-applications.tsx) initializes draft and reports on mount; [Builder](../apps/web/src/features/scenario-builder.tsx) keys by template. Returning to the *same mounted editor* need not reinitialize it. This mechanism fits the observed same-route failures versus cross-route successes. [Existing test](../tests/e2e/onboarding.spec.ts) starts on a different draft, restarts and escapes; it does not finish from Local Applications. |
| Execution / accuracy | [Traffic](../apps/local/src/runner/traffic.ts) correlates a request object with its terminal observation; HTTP and override verify bytes, type and no-store, abort needs failure without response. [Gateway](../apps/local/src/runner/gateway.ts) holds a ready response, not request dispatch. [Steps](../apps/local/src/runner/steps.ts) retry conditions, restrict fills and use exact locators. A first passing sample is not a stability interval. |
| Verdict / comparison | [Verdict logic](../packages/contracts/src/verdict.ts) prioritizes execution faults and invalid proof, checks ordered outcomes, then insufficient matches before behavioral success. [Comparison](../packages/contracts/src/comparison.ts) checks revision, environment, viewport, timeouts, capture, cleanup and proof. It does not establish temporal relevance of an assertion or causation. A different fixture variant is not a source-code review. |
| Local API / persistence | [Server](../apps/local/src/api/server.ts) checks numeric loopback, Host, origin/fetch metadata and a per-launch token, limits JSON and streams. [Run management](../apps/local/src/api/runs.ts) uses single admission, cancellation arbitration and committed terminal state. Fail-closed storage errors can intentionally block future work. The [store](../apps/local/src/storage/history.ts) retains critical history: optional diagnostic limits are **not** a total disk cap. |
| Isolation / cleanup | [Sandbox launch](../apps/local/src/runner/browser.ts), fresh contexts, blocked service workers, fixed gateway and [Windows Job Object](../apps/local/src/runner/Job.cs) address different risks. Sampled browser/renderer integrity 8192/0 and zero active members at exit; gateway-loss probe yielded transport failure. The denial probe reported zero sink connections. These checks do not prove arbitrary egress impossible. Keep the [M6.5 restriction](../evidence/03-build-m6.5.md). Abrupt controller loss may leave scratch data. |
| Adapter | [Worker](../apps/adapter/worker.ts) allows enumerated assets/GETs and uses a deny-only listener. The trusted Node caller supplies code, not just data. [Report validation](../packages/contracts/src/portable-result.ts) checks scenario and execution consistency, not authorship; [UI](../apps/web/src/features/local-application-results.tsx) appropriately says “Reported”. Fixture digest is optional and caller-supplied. Do not use imported reports as an attested CI gate. |
| Maintenance | The [controller supervisor](../apps/local/src/runner/supervisor.ts) and [adapter guardian](../apps/adapter/guardian.ts) have separate process lifetimes, IPC and failure handling. Sharing verdict/step semantics helps; two browser paths still require parity tests. This is considerable infrastructure for three customer-facing examples plus a diagnostic fixture. |
| Dependencies / platform | Locked Windows install succeeded, including the x64 .NET Framework compiler; candidate npm audit returned zero known advisories. [Toolchain](../.github/actions/windows-toolchain/action.yml) checks exact versions. Pins aid replay but require deliberate browser/security updates. No configured lint gate. Windows-specific job accounting and compiler requirements rule out promising macOS/Linux by simply changing an install line. |

### Performance and accessibility

- Candidate locked install 13.1 s, browser provisioning 2.2 s with cache available, build 5.8 s. Vite reported entry JS 377.61 kB / 121.07 kB gzip, evidence UI 115.91 / 34.58 kB. In one local sequence, navigation until the first main heading was visible took about 44–155 ms across five destinations. This is not time to interactive. Browser runs took 1.06–4.08 s in the four pairs. A fresh browser buys isolation but limits throughput.
- [Completed-run loading](../apps/web/src/features/evidence-ui.tsx) sequentially reads pages up to a 1,000-row threshold, then filters. Evidence Explorer and comparison pickers can omit older history without a clear boundary; Test Runs has pagination. Static finding, not a 1,000-run benchmark.
- At 1280×720 the catalogue form had 12 visible inputs/selects/textareas in Basic versus 24 in Advanced; measured main scroll heights 1,755 vs 2,450 px. Local Applications with instructions expanded reached 3,500 px, or 5,868 at 390×844. The challenge is finding the right step, not just fitting the width.
- Thirteen targeted axe scans (WCAG 2 A/AA and 2.1 A/AA tags) found no tagged violations: welcome, chapter 5, result, comparison, stock pair, TicketDesk desktop and narrow, scenario details, settings, dark dashboard, dark demo, dark narrow builder and narrow mixed-revision comparison. Tested focus, Escape, compact menu and headings, not Narrator speech, low-vision comprehension or real participant success.

### Regression reliability

[Full command ledger](../evidence/v0.2.0-competition-audit.md#verification-ledger). Candidate: typecheck/build passed, 41 unit, 32 integration, 20 browser/process, 11 adapter, 24 compiled controls, 45 E2E and 7 focused release checks passed. Both tooling checks and the separate historical preview probe passed. One Playwright worker, zero retries. The focused cases overlap E2E, and compiled controls overlap source tests.

I separately ran the **downloaded v0.1.0** source: typecheck, build, 41 unit, 32 integration, 19 spike, 24 compiled, 39 E2E, 7 focused and the collector test all passed. The archive has neither adapter tests nor the newer crash control.

A green local run does not erase the [earlier 6/7 release check](../evidence/final-audit.md), [19/20 gateway-loss result](../evidence/v0.2.0-feasibility.md), [34/39 candidate](../evidence/v0.2.0-adapter-mvp.md) or later test corrections. The [M3 rerun](../evidence/v0.2.0-visual-integration.md) did not establish the original root cause. I did not reproduce those failures in the candidate gates. The new counterexamples show why counting green tests alone overstates coverage.

## 5. Competitive value

I checked the following primary docs/repositories on 21 December. These are documented capabilities, **not** speed comparisons or claims that a competitor lacks every unmentioned feature.

| Alternative | Verified overlap | When I would choose it instead |
|---|---|---|
| [Playwright routing](https://playwright.dev/docs/api/class-route), [request lifecycle](https://playwright.dev/docs/api/class-request), [assertions](https://playwright.dev/docs/test-assertions), [Trace Viewer](https://playwright.dev/docs/trace-viewer-intro) | Fulfill/abort, distinguish finished 503 vs failed request, auto-retry UI expectations, inspect trace. | Existing E2E suite, real app flows, custom setup and CI. A helper can count hits and require proof; FaultLab packages that discipline as a default, not an exclusive capability. |
| [Requestly HTTP Interceptor](https://requestly.com/products/http-interceptor/) | Mock/modify responses, cancel requests and simulate delay. | Fast exploration against an existing development app. FaultLab's pitch is a saved UI expectation, proof and comparable pair, not easier interception. |
| Chrome DevTools [Request Conditions](https://developer.chrome.com/docs/devtools/request-conditions?hl=en), [Overrides](https://developer.chrome.com/docs/devtools/overrides), [Recorder](https://developer.chrome.com/docs/devtools/recorder/reference?hl=en) | Block/throttle resources, replace content or headers, record, replay and export flows. | One-off diagnosis with almost no setup. Do not dismiss Recorder as manual-only. FaultLab puts proof, result classification and comparison together. |
| [Chaosbringer](https://github.com/mizchi/chaosbringer/tree/7733c0c3bbfdc976e7f4f3fa4bcc97c6e93a73b0) and [recipe verification](https://github.com/mizchi/chaosbringer/blob/7733c0c3bbfdc976e7f4f3fa4bcc97c6e93a73b0/docs/cookbook/recipe-cli.md) | Browser chaos and replayable, verifiable recipes. Direct counterexample to a “first replayable fault tool” claim. | Broader exploratory or recipe-led testing. FaultLab's narrower deterministic, local verdict is easier to explain for a single incident. |
| [Shopify Toxiproxy](https://github.com/Shopify/toxiproxy) | TCP proxy and network faults such as downstream latency. | Service/network behavior. A transport fault is not equivalent to a browser receiving a specific invalid HTTP 200 payload. |

**Why pick FaultLab?** For a reviewer who wants to see the same failure recur and the exact failed expectation turn green without reading test code. The most memorable feature is actually the third run: a healthy-looking interface **cannot pass when the fault is absent**. Injection and replay alone are not original. Even the proof advantage is reproducible with existing frameworks.

**Is setup justified?** For the public lab, only if the goal is instruction or evaluating this implementation. For the private adapter, possibly after repeated use of an existing integration. Today the person most able to build the asset registry, synthetic handlers and selectors is also able to write a Playwright spec. The beginner who would benefit from a form is least equipped to supply those dependencies. No measured time-to-first-test data justifies claiming a productivity advantage.

## 6. Competition assessment

The [official GeeksforGeeks page](https://www.geeksforgeeks.org/build-with-codex) confirms the collaboration, invite-only professional audience, a real build, submission and a month-long contest. It describes a workshop with five checkpoints, not an eight-stage scoring table. I could not verify the numerical rubric, artifact rules, individual-work conditions or deadline from that page. The following uses **the supplied brief**, not an official score, eligibility certification or ranking forecast.

| Category | Score | Reason for deduction |
|---|---:|---|
| Lifecycle completeness | **24/30** | All stages have traceable outputs. −3 for nonpassing hosted verification; −2 for no independent-machine or completed human gates; −1 for unresolved historical release variability. |
| Codex capabilities | **21/25** | Multi-stage engineering, real browser work, delegated review, recovery, skill and workflows are evidenced. −2 for selective summaries and two unrecoverable assignments; −1 for sparse contemporaneous selection rationale; −1 because skill/command attribution is only partly machine-verifiable. |
| Effort and depth | **17/20** | Substantial correlation, guardian, persistence and failure tests. −2 for no end-to-end project integration in the judge-accessible build; −1 for untested contract-quality failure modes. No credit for token volume. |
| Product craft | **9/15** | −2 for Windows/toolchain friction, −2 for misleading confidence with weak checks, −1 for stale scenario defaults and −1 for evidence navigation/diagnostic friction. Unpublished tours earn no offset. |
| Originality | **6/10** | −2 for established interception and assertion primitives; −2 for existing recipe/replay competition. Credit for packaging confirmation, inconclusive handling and same-revision comparison together. |
| **Total** | **77/100** | Public deliverable only. The TicketDesk result strengthens the future case, not today's public functionality. |

**Source and contribution:** public repository, [AGENTS.md](../AGENTS.md), tests, MIT license, [third-party notices](../THIRD-PARTY-NOTICES.md) and runnable source are present. Of 46 public commits, 26 use `docs:`; the remainder include real increments such as [sandbox execution](https://github.com/SumukhHebbar11/faultlab/commit/6b5f4f8), [proof and replay](https://github.com/SumukhHebbar11/faultlab/commit/6fe89e1), [contradictory-pass fix](https://github.com/SumukhHebbar11/faultlab/commit/91ba244) and [CI](https://github.com/SumukhHebbar11/faultlab/commit/ff1bc05). Not a one-shot source dump. Two Git author name/email identities occur; the first four commits use the minority identity. That is not proof of two people or of one. Explain provenance rather than silently asserting sole authorship. Historical agent delegation is not human participation. TicketDesk is separately attributed to Google Antigravity; count the integration work, not that application's creation, as FaultLab Codex evidence.

## 7. Evidence-pack audit

### Lifecycle traceability

| Stage | Trace | Audit conclusion |
|---|---|---|
| Understand | [Research](01-understand.md), [sources](../evidence/01-understand.md) | Real alternatives considered; personas and demand are hypotheses. |
| Plan | [Plan](02-plan.md), [review](../evidence/02-plan.md) | Explicit gates, fallback and handoffs. Do not treat planned URLs or deletion endpoints as shipped. |
| Build | [Milestone index](../evidence/README.md), [M6.5](../evidence/03-build-m6.5.md), [M7](../evidence/03-build-m7.md) | Code and history support progression. Refusing unsupported confinement is better evidence of judgment than a scope-expanding workaround. |
| Test | [Matrix](../evidence/04-test-matrix.md), [defects](../evidence/04-test-defects.md), [pilot protocol](04-usability-pilot.md) | Reproductions and checks, not proof that four people completed the pilot. |
| Review | [Findings](../evidence/05-review-findings.md), [ledger](../evidence/05-review-artifacts/repeat-gate.json) | Rejected builds and real corrective commits. Delegated cross-check is not unaffiliated human review. |
| Document | [Setup record](../evidence/06-document.md), [guide](user-guide.md) | Setup worked here. Same-host validation, not a clean external user machine. |
| Ship | [Shipping evidence](../evidence/07-ship.md), [published asset](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0) | Downloaded, verified and ran. The tag predates later evidence corrections and automation. |
| Automate | [CI](../.github/workflows/ci.yml), [release verifier](../.github/workflows/verify-release.yml), [maintenance skill](../.agents/skills/faultlab-maintenance/SKILL.md) | Implemented, exercised and red. No adapter suite in CI. |

### Frozen public evidence, not the tag contents

- Downloaded the [evidence ZIP](https://raw.githubusercontent.com/SumukhHebbar11/faultlab/main/evidence-archive/faultlab-codex-evidence.zip); SHA-256 `5604cbf74b3091ca9dec0a803d94adb433f39a8f17592c0d93848c49c88edcd9` matched local. All 98 regular files matched public-main Git blobs, including every public `evidence/` file. The ZIP is not self-contained for browsing: a simple Markdown check found 100 relative link occurrences with no local destination inside it, including source, SECURITY and CHANGELOG. [Completeness](../evidence/submission/completeness.md) notes the source limitation. Prefer the web index for navigation.
- [Manifest](../evidence/submission/manifest.json), [turns](../evidence/submission/turns.md) and [appendix](../evidence/submission/conversation.md): 18 sessions, 22 completed turns, of which 20 are lifecycle work; three delegated turns across two sessions. Stabilization and publication are the last two, not extra stages. Inclusive cutoff 2026-12-19 03:58:23.623 UTC. Later correction/publication and v0.2 are **not** missing lifecycle turns.
- All 22 have reply entries, timestamps, durations and counters; 20 have prompt excerpts or summaries. Two delegated planning assignments have no readable payload. I checked all 16 curly-quoted excerpt spans in the reviewed prompt/reply fields against same-role retained messages within their turn windows after whitespace normalization. All matched. This does not authenticate unquoted summaries or prove logs are complete. All 38 distinct hash-like commit references extracted from reviewed commit fields matched public ancestry; association need not mean the commit was authored in that turn.
- Runtime telemetry: Sol high 12 turns (one Plan), Sol medium 3, Astra xhigh 6, Astra high 1. [Selection record](../evidence/submission/model-selection.md) distinguishes confirmation for Understand and Ship from retrospective reasoning. Total input 157,611,915 including 154,537,864 cached; output 697,357 including 152,681 reasoning; reported total 158,309,272. Input plus output reconciled per turn. **Not** billing, unique text, continuous human effort or evidence of quality. Call-count sums match call arrays; 148 calls are simply “other.” Skills and capability labels are reviewed annotations, not exhaustive command logs.
- Recounted 20 unique review runs on one revision: 10 Broken failures, 10 Fixed passes, all confirmed 503 and verified cleanup. [Matrix](../evidence/05-review-artifacts/fault-matrix.json) has eight corresponding fault/variant outcomes; [missing control](../evidence/05-review-artifacts/missing-fault.json) has three inconclusives; [watchdog](../evidence/05-review-artifacts/watchdog.json) records deadline despite confirmation. These are historical artifacts, not today's observations.
- No tracked raw rollout/private-store paths found. Pattern checks of tracked docs, evidence text, workflows and repository skills found no obvious private user paths, email addresses or common credential signatures. Reviewed screenshots as contact sheets and inspected new captures; historical TicketDesk uses synthetic data. This was not complete OCR, forensic history scanning, or a guarantee against every secret. Git author metadata remains public.

### Separate v0.2 work

[Feasibility](../evidence/v0.2.0-feasibility.md) → [adapter](../evidence/v0.2.0-adapter-mvp.md) → [visual integration](../evidence/v0.2.0-visual-integration.md) → [onboarding](../evidence/v0.2.0-m4-onboarding.md) → [initial TicketDesk denial](../evidence/v0.2.0-m5-ticketdesk.md) → [corrected registration and replay](../evidence/v0.2.0-ticketdesk-replay.md) → [Detailed Tour](../evidence/v0.2.0-m6-guided-experience.md). These are separate milestone notes, not an equivalent public turn pack. I validated 14 stored reports against their scenarios with the current reader, including both denied M5 reports and legacy stock data. That checks compatibility, not authenticity. I also reran the decisive workflows.

The M4 report records human difficulty with technical fields; M6 records appreciation of the tour. Neither is a pilot. The M6 statement that drafts and imports survive is too broad (H3). [User guide](user-guide.md) still says “Tour” and implies path choice on welcome; the actual control is Help, then the Quick Tour choice. [Architecture](architecture.md) says hash routes; [router](../apps/web/src/app/router.tsx) and measured URLs use browser history. The [test guide](testing.md) labels historical counts but lacks the candidate's complete matrix. Local-only GitHub links are not public evidence: the [adapter change](https://github.com/SumukhHebbar11/faultlab/commit/ea35a003a7a78519792cddfd41ced669a0e86b5f) returned 404 anonymously. The [audit evidence](../evidence/v0.2.0-competition-audit.md) records recovered runtime counters separately rather than rewriting those notes.

## 8. Findings by severity and prioritized improvements

Severity measures submission credibility and user harm, not exploitability. Effort is my estimate for one engineer including focused tests; no change is authorized by this audit.

| ID / severity | Finding and consequence | Priority, acceptance test and estimated effort |
|---|---|---|
| Critical | **None demonstrated** under the trusted, synthetic scope. No supported arbitrary-origin capability established. | Do not relax controls to enlarge the demo. |
| H1 · High | **Submission mismatch.** Public main and ZIP cannot deliver the two tours or independent preview story. The best adoption evidence is local-only. | **P0**, 2–4 h: make every judge-facing feature claim name a reachable version. Either submit only the public lab story or, under separate authorization, qualify a new candidate with reproducible synthetic assets, a versioned guide and new evidence (2–4 days). Never replace the frozen tag. |
| H2 · High | **Green without recovery evidence.** Both versions accept a precondition-only contract. A reviewer may infer a resilience guarantee from a technically accurate result. | **P0**, 1–2 days: label preconditions, warn when no required behavioral check follows the trigger, and distinguish “contract passed” from “recovery observed.” Test both counterexamples, loading-during-hold and legitimate preconditions. Preserve old revision semantics. |
| H3 · High | **Tour loses work** when the last chapter and originating editor reuse the same component. The milestone claim and test give false confidence. | **P0 for v0.2**, 1–2 days: restore by history entry on return, not mount alone. Verify both editors, same template, open reports, all dismissal paths and rapid navigation without writes. |
| H4 · High | **Red public automation.** [Latest CI](https://github.com/SumukhHebbar11/faultlab/actions/runs/50442519101) failed integration, isolation, compiled, E2E and focused gates. [Manual verifier](https://github.com/SumukhHebbar11/faultlab/actions/runs/50317551500) failed the runtime step. The [recorded integrity mismatch](08-automate.md) explains the known host limitation, not necessarily every failure. | **P0 disclosure**, 1–2 h: show latest status beside exact local results. **P1**, 2–5 days plus infrastructure: run protected browser checks on disposable medium-integrity Windows 11; keep distinct hosted checks and surface any skipped requirement. Include adapter checks for v0.2. Never disable sandboxing or hide failed jobs. |
| M1 · Medium | Changing the bundled app creates a plausible, invalid combination of defaults. The diagnostic fixture is the new builder's default, not one of the three advertised apps. | **P1**, 0.5–1 day: offer compatible starter steps with explicit preservation of edits. Test all app switches from Basic. |
| M2 · Medium | Local adapter requires manual inventory, synthetic API glue, terminal, exports and reimports. A discarded JSON body may prevent proof. | **P1**, 2–4 days: ship a small, reproducible trusted project recipe and preflight for missing assets/GETs and profile mismatch. Keep policy strict and never silently change body type. Measure time against an equivalent Playwright spec. |
| M3 · Medium | A first-time tour ends without a result. Detailed information and dense tables obscure the first failed check; the console error text can be entirely redacted. | **P1**, 1–2 days: offer an explicit next step into the 503 exercise, surface the changed expectation and safe error category first. Preserve redaction. |
| M4 · Medium | No independent installation, human task success or Narrator speech verification; past failures unresolved. | **P1**, 1–3 days plus recruitment: follow the [pilot](04-usability-pilot.md), record unassisted completion/time/errors on a second machine, and retain failures. |
| M5 · Medium | Long-lived history risk: sequential list loading, truncated picker coverage and persistent core records. | **P2**, 1–2 days: test beyond 1,000 records, label incomplete views and expose paged search and storage growth. |
| L1 · Low | Guide labels, route terminology, raw validation language and offline archive links are inconsistent. | **P2**, 3–6 h: version the walkthrough, use concrete repair hints and a link check distinguishing offline vs web-only targets. |

### What would convince me to shortlist it?

Show one compact, uncut sequence: a spinner on **completed 503**, the **same revision** on Fixed with the new message, then **all UI checks passing but INCONCLUSIVE** because the fault never arrived. Show the observed request, not just the configured rule. Explain the decision not to expose arbitrary URLs. If a separately reviewable preview is available, repeat the story on TicketDesk and disclose its registration code and the failed JSON control. The willingness to refuse a false pass is more memorable than another fault toggle.

### What would make me reject it?

A pitch saying “test any local app,” using unpublished work as proof of the downloadable product, presenting a green badge as recovery without showing the assertion, implying Retry was exercised, or hiding red CI and the adapter's trust boundary. If the competition requires an immediately usable general-purpose developer tool rather than a teaching lab, the public package falls short even though the browser engineering works.

## 9. Limits and decision

One Windows host with available caches; headless Chromium only. No second machine, screen reader speech, user study, production app, untrusted project, network-confinement certification, sustained load or broad third-party-tool benchmark. Not every possible schema permutation, race, error branch or assistive technology was tested. I used retained local telemetry, not independent attestation; scoring and estimates are judgment. I did not inspect private competition invitations, verify entrant eligibility or determine ownership from aliases. No winning odds are inferred.

**CONDITIONAL GO — ready after specific improvements.** For a public v0.1 submission, scope the pitch to the runnable lab, disclose the hosted failures and the precondition counterexample, supply a post-fault assertion checklist and the three-run demonstration, and reconcile the supplied brief with the actual entrant instructions and author attribution. If presenting v0.2 instead, first resolve H3, demonstrate the H2 guardrail, and make that exact candidate and independent example reviewable through a separately authorized release process. No publication or product fix was performed here.
