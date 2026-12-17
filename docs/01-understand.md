# FaultLab — Stage 1: Understand

**Break it before your users do.** · Research date: 2026-12-17 (Asia/Kolkata)  
**Recommendation: CONDITIONAL GO** for a narrow, local-first workflow. The problem is worth solving; the gap is making failure handling easy to reproduce and verify, not making it possible to inject faults. [Sources and evidence](../evidence/01-understand.md).

## Problem and audience

When an API returns a 503, responds slowly, fails at the transport layer or delivers invalid data, a frontend can spin forever, show stale or misleading UI, or fail to recover. A developer who finds the behavior manually still needs to record what triggered it and rerun the same check after a fix. Playwright and Cypress already solve this for teams willing to write and maintain an end-to-end (E2E) test. The unverified opportunity is to shorten the path from a local bug report to a repeatable check.

| Priority | User | Realistic job |
| --- | --- | --- |
| Primary | React/TypeScript frontend developer on a small team without mature E2E coverage | Make a read API return 503, verify the error state and bounded loading, then rerun the same scenario after a fix. |
| Secondary | QA engineer or frontend reviewer who can run a local build | Hand off a saved scenario for an aborted request or invalid response and review exactly which expectation failed. |
| Not the MVP | SRE, established automation team or production incident responder | No production, throughput, infrastructure, or broad CI-suite replacement. |

These are user hypotheses, not interview findings. Other good fits: show loading during a fixed delay and recover afterward; show a fallback for invalid JSON without treating an empty UI as success.

## Competitive landscape

Documented capabilities, not hands-on results. The right column is an assessment of fit, not a claim that competitors cannot implement the workflow.

| Product | Verified upstream capability | Meaning for FaultLab |
| --- | --- | --- |
| [Playwright](../evidence/01-understand.md#pw) | Browser routing, response fulfillment/abort, auto-retrying assertions, codegen with assertions, UI Mode and Trace Viewer with network/console evidence. | Strongest substitute for engineers; most primitives and evidence already exist. FaultLab must remove scenario-authoring and triage work, not rebrand the runner. |
| [Chaosbringer](../evidence/01-understand.md#cb) | Playwright-based fault injection with seeded runs and invariants; recipes can be saved, replayed and verified, with documented regression workflows and step screenshots. | Closest product overlap. Repeatability, screenshots, and regression verification are not novel. Compete on guided explicit authoring and a narrower evidence-backed verdict. |
| [Requestly](../evidence/01-understand.md#rq) | Graphical rules for response overrides, delay and cancellation; sessions can seed mocks; rule integrations with Playwright; API Client collection assertions. | Strongest visual interceptor. API assertions and imported rules overlap; the proposed difference is binding the rule to a browser UI assertion and a before/after rerun in one local record. |
| [Chrome DevTools](../evidence/01-understand.md#cd) | Block/throttle by request pattern, override response content/headers, and use Recorder to add assertions, replay and export flows. | Strong zero-install baseline for Chromium users. A nicer network panel or browser recorder would not justify FaultLab. |
| [Chaos Maker](../evidence/01-understand.md#cm) | Code-driven fault presets, browser-test adapters, fault event reporting and deterministic stream-fixture replay. | Already tackles frontend resilience, including richer fault modes than this MVP; do not compete on breadth. |
| [Cypress](../evidence/01-understand.md#other) | Coded browser tests with retrying assertions; `cy.intercept()` supports stubbed responses, delay, throttling and network errors. | Credible full-stack testing alternative for teams already writing specs. |
| [Ghost Inspector](../evidence/01-understand.md#other) | Codeless recorder/editor with assertions, screenshots and cloud-synced tests. | Visual browser assertions are not novel either. Local operation plus first-class fault evidence is the distinction to validate. |
| [MSW and Toxiproxy](../evidence/01-understand.md#other) | MSW mocks traffic in-browser via a service worker or in Node; Toxiproxy injects transport-level conditions such as latency or resets. | Useful components of an existing test stack, not direct equivalents to the proposed author–run–inspect–rerun experience. |

**Proposed differentiation:** A developer creates one saved **fault contract**: request match + injected outcome + browser steps + explicit UI expectations. Each run must show **the fault actually happened**, then distinguish a UI failure from an invalid run. Rerun the unchanged contract against the fixed revision and compare the two verdicts and their evidence. Visual interception alone competes with Requestly; a code-first kit competes with Playwright and Chaosbringer. Choose the focused React workflow only if it makes this complete job easier than those alternatives. Otherwise, use the existing tools rather than build another general platform.

## Technical feasibility and limits

**Verified primitives.** Node.js can serve a local controller and launch Playwright's version-matched Chromium; React and TypeScript are core to the builder/results UI, with a typed scenario shared by the controller and runner. Register context routes before navigation. Playwright can fulfill a request with a chosen status and raw body, abort it, or allow a delayed passthrough (the hold is FaultLab logic, not real link throttling). HTTP 503 is a completed HTTP response; a transport abort should be recorded as a request failure, not a status code. Contexts give separate browser storage, not separate server state. [Playwright](../evidence/01-understand.md#pw) · [Platform docs](../evidence/01-understand.md#platform)

| Limitation | MVP response |
| --- | --- |
| Service workers, caches and redirects | Service-worker-handled traffic can bypass routing; block workers and disclose changed behavior, including Playwright routing disabling the HTTP cache. Exclude apps that require service workers, and do not support redirect-dependent targets. Report no match as invalid, never green. |
| CORS and cross-origin traffic | Scheme, host and port define origin. Cross-origin fetches can require preflights and browser-enforced credential/header rules. Use same-origin assets and API; suggest an existing local dev proxy for split frontend/API setups. Do not disable browser security or fake CORS behavior. |
| Auth, browser storage and replay | Fresh nonpersistent context per run: no existing Chrome profile, imported cookies/tokens, SSO, MFA or login recipes. Use a public-by-design local synthetic fixture, reset server data between fixture runs, and disclose that a third-party local backend still has its own state. |
| Test determinism | Use fixed data, declared time budgets and auto-retrying assertions, not arbitrary waits between actions. Record scenario revision, fixture/build label and engine/browser versions; repeat the same conditions, not exact wall-clock timing or pixels. |

**What a verdict means.** Verify the matched route and applied outcome from runner/browser observations, not just from the configured rule. Then evaluate user-authored checks such as visible error text or a spinner gone within a deadline; pair spinner absence with a positive state so a blank page cannot pass. A single observation cannot prove a state stayed true over time. Screenshots, console messages and network events are context, not automatic proof of correct UX, root cause, accessibility, backend side effects, security or complete coverage. Report **pass** only with a confirmed injection and all checks satisfied; **fail** for an unmet UI expectation after confirmed injection; **invalid** for missing or ambiguous injection, blocked target, setup or runner failure. Preserve the reason and any partial evidence.

## Security and privacy boundaries — proposed

- Treat the browser as privileged automation on the developer's machine. Bind the controller to loopback, validate Host and Origin on mutating runner calls, require a per-launch request token, and deny application access to the controller. No remote listening, arbitrary Node/JS execution, or credential import.
- Start with an explicit `http://127.0.0.1:<port>` app origin, distinct from the controller, and a trusted, disposable test app. Deny other destinations by default, including disallowed redirect destinations, and validate that enforcement before supporting user-entered targets. Use a fresh, non-elevated Chromium process with sandboxing enabled and verified on the supported host (Playwright's launch option defaults to false). Routing is not a complete egress or process-security boundary. If confinement cannot be verified, ship the bundled fixture only rather than treating arbitrary targets as safe. [Platform/security sources](../evidence/01-understand.md#security)
- Store only bounded local evidence: allowlist network metadata, omit headers/bodies/credentials and query strings by default, cap console capture, allow deletion, and treat screenshots/console/paths as potentially sensitive. Render evidence as data, not active markup. Publish only reviewed synthetic fixture evidence; never commit user run data.

## One-developer, one-month MVP — proposed

- **Author:** one visual form per scenario (no canvas or recorder); one exact same-origin Fetch/XHR GET path, query ignored by design, and one selected fault. Support synthetic HTTP errors, fixed delay before passthrough, transport abort, and raw body override for valid, shape-invalid or syntactically invalid JSON. Tell the user which requests matched and require the declared hit count.
- **Run and inspect:** one Chromium tab and one execution at a time; open target, click or fill using a role/name or test ID, then assert visibility, absence or text. Results show matched request/outcome, per-step/assertion outcomes, relevant bounded console errors, and one failure/final screenshot. Save versioned local scenarios and retain two selected run summaries and evidence for a before/after comparison; no general trace viewer.
- **Demonstrate:** a bundled original fixture with broken and fixed variants sharing the same endpoints, selectors and data. The same saved scenario must fail on the broken revision and pass on the fixed one under a confirmed fault. Use actual browser and runner observations, not fabricated result rows. Target a runnable local release, not a hosted runner.
- **Defer:** nested rules, randomness, automatic discovery/root-cause analysis, visual diffs, action recording, multi-tab, WebSocket/stream faults, cross-origin APIs, authenticated targets, non-Chromium engines, cloud/AI dependencies and production targets. If time slips, cut fill steps and extra visual polish before cutting fault proof, assertions, or regression replay.

## Proposed release evidence and thresholds

| Dimension | Acceptance target (not measured) |
| --- | --- |
| Injection correctness | All four modes pass independent fixture checks. For fulfillment, Chromium observes the expected status/body, including malformed bytes, and the replaced request never reaches the fixture server. Abort yields a request failure with no HTTP response. A 750 ms delay holds dispatch for at least 750 ms by a monotonic clock and reaches the fixture endpoint once. Wrong method/path is unaffected; absent or wrong hit counts are invalid. |
| Replay and isolation | Ten fresh runs each against broken and fixed variants with one unchanged saved scenario: 10/10 expected fails and 10/10 expected passes, identical expected hit count, no state carried between runs, and a healthy no-fault control passes. Preserve the differing assertion evidence. |
| Assertion accuracy | Positive and deliberately unmet visibility, absence and text checks all return their fixture-defined verdicts; an eventual-state check honors its deadline. Missing fault or interrupted setup cannot return pass. |
| Usability | At least 3 of 4 representative first-time users, unassisted and after setup, can author a 503 check, identify the failed assertion, and replay it on the fixed variant within 10 minutes. Record completion/time and breakdowns. Separately compare the same job with the familiar existing tool; do not claim a speed advantage without data. |
| Safety and evidence | A separate synthetic fixture outside the allowed origin sees zero requests in policy checks, including a redirect attempt; captured evidence matches the observed run and intentionally populated sensitive fields are absent from the saved network metadata. |

**Human decision before Stage 2:** Approve the local, unauthenticated, same-origin scope and fixture-only fallback; confirm the target user, supported release host and priority of the fail→fix replay over broader features. If the sandbox, fault-verification prototype or usefulness check does not support this direction, narrow to the fixture or stop rather than claiming broader coverage.
