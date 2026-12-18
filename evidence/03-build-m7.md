# Stage 3 · M7 — Interactive React playground and Build verification

FaultLab is an interactive frontend resilience laboratory for designing controlled failure scenarios, observing actual Chromium behavior, and verifying recovery strategies. The release is limited to bundled fixtures. M6 was approved; the human accepted M6.5's [NO-GO for developer-owned apps](./03-build-m6.5.md) and authorized only M7. Formal Test and publication were not authorized.

## Delivered workflow

From a fresh Dashboard, choose **Start guided demo**, select an example, inspect the failure and its source, and load a validated template into the Scenario Builder. The template is an editable draft, not a seeded scenario or result. **Run scenario** saves the contract and launches real Chromium. Evidence Explorer shows the observed assertion and fault, and the Replay control loads the same saved revision on the other variant. Comparison aligns the assertions, checks both fault proofs and environment, and explains what the verdict establishes. A run screenshot is a checkpoint, not an assertion.

| Bundled React example | Template | Broken behavior | Corrected behavior |
| --- | --- | --- | --- |
| Product catalogue | HTTP 503 · `GET /api/catalogue` | Loading never clears after the response. | Reports service unavailability and offers a keyboard-operable retry. |
| Product catalogue | Network abort · `GET /api/catalogue` | The failed request is shown as an empty catalogue. | Separates transport failure from empty data and offers retry. |
| User profile | Response override · `GET /api/profile` | HTTP 200 with an invalid JSON shape looks like a missing profile. | Validates the shape, explains the response problem, and offers retry. |
| Analytics dashboard | Response delay · `GET /api/analytics` | A generic loading message persists until the report arrives. | Announces extended loading, then shows the report when its data arrives. |

The console keeps dark/light themes, visible focus, the same navigation on desktop and compact displays, and explicit bundled-fixture scope. The Dashboard, Scenario Library, Run History, Evidence Explorer, Comparison, and Settings explain what is empty or available without promising features the release cannot perform. Revision history, scenario editing, cancel and the live monitor use the existing operations; the guided path does not introduce a second execution mechanism.

## Implementation and security decisions

- Built from verified M6 plus the completed M6 evidence recovery (`b264201`). [M6.5](./03-build-m6.5.md) and its reviewed session were carried over in `1c5ad7e`. Branch `stage3/m6.5-confinement-spike` remains at `3b54737`; no `experiments/` source or experimental permissions are on the production branch.
- Reused the schema-checked scenario contract, versioned JSON stores and worker/gateway. The entry path is now an exact four-value allowlist: the unchanged synthetic fixture at `/` plus three React examples. Every React run creates its own loopback listener with only its own document and exact GET endpoint. Locally built script and CSS are included in that document, with hash-based CSP, so no general asset route or user-requested URL is needed. There are no new runtime dependencies, methods, action types, cloud calls, proxies, or privileges.
- Existing sandbox opt-in, Job Object cleanup, origin/method admission, credential stripping, transcript redaction, screenshot masks, and authenticated API controls remain in use. The fixture never echoes override bytes: responses are decoded and checked against bounds and known synthetic values. Only exact reviewed feedback strings were added to assertion summaries. Authored override/fill inputs remain in revisions by design, not as recorded network payloads.
- Stored M6 revisions and runs remain readable. M7 identifies itself as runner `m7`; comparisons of old runs against newly executed M7 runs correctly report a runner-version mismatch. Re-run both variants on M7 when verifying a fix under M7 conditions.
- Do not interpret CSP, loopback HTTP admission, or Chromium's sandbox as independently verified network egress confinement. M6.5's negative finding stands. No external or user application was exercised.

## Development findings

- The pre-M7 test failed at the missing guided-demo entry point. The first real guided trace then confirmed a 503 and FAILED verdict, but redacted the new loading state. The screenshot check correctly refused to attach an unverifiable view. Shared fixture feedback constants now define the narrow evidence allowlist; arbitrary expected/observed text remains redacted.
- The first catalogue retry control would have replaced the focused element. The corrected control preserves the same keyboard focus across a transient 503 and the successful retry. This is tested independently from verdicts.
- The development checkout had an open Vite process holding Windows native DLLs. An in-place clean install hit EPERM; local dependencies were restored without stopping that process. npm's incremental lockfile operation had also pruned other-platform optional artifacts. The committed lock keeps those original pins and adds only the demo workspace and link. The actual clean-install gate ran in an isolated checkout and did not use that in-place install.
- Chromium comparison inspection caught a stale runner version label before the release gate. Both admission and final manifests now get the same M7 runner version from one constant.
- In the first full Chromium suite, the missing-fault control received the intended INCONCLUSIVE verdicts, but the test expected optional list-summary counts in the detail report. The check was corrected to require the persisted load action and the actual passing assertion. No production change, new admission retry, or change to verdict expectations was made. The original 20-run repeat gate and its measurements are retained.

## Verification

Release host: Windows 11 Home Single Language x64 26H2 (26300.10253), Node 24.18.0, npm 11.5.2, TypeScript 7.0.2, Playwright 1.66.0, Chromium Headless Shell 160.0.8195.19 (revision 1259). Verification used a detached checkout of the staged implementation tree, a new npm cache, a new Playwright browser directory, and disposable data directories. No second physical machine or fresh OS image was used.

### Guided demonstration and consecutive runs

- [Guided results](./m7-runs/guided-results.json): revision `1b3fbdd0-cdb5-416e-8f36-c606b1b26bbc`. Broken `aacb31a4-40aa-49bb-89fd-ec5690d0151f` **FAILED** in 2,853 ms; corrected `88550029-f1d6-46ee-8e35-4cb37d912348` **PASSED** in 1,445 ms. Both confirmed 1/1 HTTP 503 and verified cleanup. The failing assertion observed “Loading…” instead of the recovery message. Its screenshot reopened after the first controller restart; the fixed run used the original ID and digest. A second restart reopened both PNGs and the saved fix comparison. The two screenshots are different checkpoints, as the UI notes.
- [Four-fault matrix](./m7-runs/fault-matrix.json): all eight variant/fault runs reported the expected FAILED/PASSED verdicts, 1/1 confirmed, and verified cleanup. Chromium completed HTTP 503 for the service fault; reported an aborted transport with no response for the network fault; completed HTTP 200 with exact replacement bytes for the override; and completed HTTP 200 after two gateway holds of at least 1,100 ms. All six variants also rendered healthy data under real Chromium without a FaultLab verdict.
- [Repeat gate: all 20 run IDs, counts, verdicts and durations](./m7-runs/repeat-gate.json). In a single pass with zero retries, catalogue revision `c7652270-5181-442c-8380-1713b72578ea` was **10/10 FAILED** when broken and **10/10 PASSED** when fixed. All 20 were distinct, with exactly one matched and confirmed HTTP 503, one expected, and verified cleanup. Digest `c3671a3bd34df91ff2e91d34f21fe508fef011d5d8f23fd6ec752ce0f40794a1`. Broken durations: 2,752–3,064 ms; fixed: 1,166–1,537 ms. Durations are admission to terminal commit, not network latency.

### Chromium screenshots

[Dashboard](./m7-screenshots/dashboard.png) · [Demo Playground](./m7-screenshots/demo-playground.png) · [Scenario Builder](./m7-screenshots/scenario-builder.png) · [Evidence Explorer](./m7-screenshots/evidence-explorer.png) · [Comparison](./m7-screenshots/comparison.png). Captured from the tested production build, inspected in the actual Chromium flow, and limited to owned synthetic information. Local preview: [127.0.0.1:4187](http://127.0.0.1:4187), using a separate empty store.

### Windows verification commands and outcomes

| Command | Measured outcome |
| --- | --- |
| `npm.cmd ci --no-fund`; `npx.cmd playwright install chromium` | Clean install in the isolated checkout: 211 packages installed, pinned full Chromium and Headless Shell downloaded into a new browser location. Production controller served HTTP 200 on the exact loopback host with zero saved scenarios in the fresh preview store. |
| `npm.cmd run typecheck`; `npm.cmd run build` | Green. Strict Node/contracts, React fixture and console typechecks; Node/Windows guardian and both production bundles built. No generated runtime bundles are committed. |
| `npm.cmd audit --audit-level=low`; `npm.cmd ls --omit=dev --depth=0` | No reported vulnerabilities; resolved production workspace dependencies. No upstream package versions changed. |
| `npm.cmd run test:unit` | **37/37**: 24 contract/template/comparison tests and 13 runner/evidence/storage tests. |
| `npm.cmd run test:spike` | **19/19** (18.56 s). Sandbox/job assertions, denied synthetic sinks, redirect and HTTP checks, gateway loss and interruption cleanup. Sampled browser/renderer Windows integrity 8192/0; zero active owned members after interruption. |
| `npm.cmd run test:integration` | **32/32** (55.67 s). Authenticated loopback API, durable writes and failure recovery, revision identity, evidence limits/corruption, fault attribution and cancellation/cleanup. |
| `node --test --test-name-pattern='healthy response plus' dist/apps/local/src/runner/scenario.integration.js` | **1/1** compiled missing-fault control; 0 matched, 0 confirmed, 1 expected, INCONCLUSIVE. |
| `npm.cmd run test:e2e -- --reporter=line --output <private-test-output>` | **26 passed, 1 test-harness failure** (3.2 min, zero retries). All 20 M1–M6 Chromium regressions and six M7 tests passed, including guided restart, healthy baseline, keyboard retry, allowlisted fixture HTTP, the four-fault matrix and the 20-run repeat gate. The existing M5 test decoded the screenshot and verified mask pixels; the M6 checks preserved screenshot ownership and recovered a killed controller. |
| `npm.cmd run test:e2e -- tests/e2e/release.spec.ts --grep 'every assertion passing' --reporter=line` | **1/1** after correcting the detail-report assertion lookup (8.7 s); [three cases](./m7-runs/missing-fault.json) recorded a completed action and a passing assertion, but remained INCONCLUSIVE with 0/1 faults and verified cleanup. The 20-run gate was not rerun or replaced. |
| `node --test scripts/collect-evidence.test.mjs`; `node scripts/collect-evidence.mjs`; `git diff --check` | Collector regression **1/1**, sanitized pack regenerated with nine completed sessions, whitespace check clean. |

**Accessibility:** zero violations in 34 automated axe scans across both console themes, results, history, compact onboarding and all six healthy React variants. Keyboard checks covered menu dismissal, route focus, radio selection, form editing, evidence navigation, retry, replay and comparison. Responsive checks covered 320 CSS px through desktop, with scrolling contained in evidence tables. Automated scans do not replace manual screen-reader verification.

**Process cleanup:** No test controller listened on 4174 or 4177 after test completion, and no scoped test worker, Chromium process or guardian remained. The preview on 4187 is intentional. As in M6, abruptly killing the controller can leave a worker scratch directory; that is distinct from process survival. The execution tool blocked optional recursive cleanup of the disposable gate temp root, so it was left private and separate from the preview and the default data store.

## Build disposition

**CONDITIONAL GO for Stage 4 — Test**, bundled fixtures only and subject to human authorization. No unresolved product defect was observed in the completed M7 build gates. Manual Narrator verification and a clean physical machine/OS image were unavailable; the isolated-checkout install verifies project provisioning on the existing Windows host. Formal first-time participant usability has not been run. The independently confined user-target gate remains **NO-GO**.

Local implementation and tests: `839ed0d`. See the [challenge log](../docs/challenge-log.md) for stage decisions and the local verification commit in Git history.

## Codex evidence

Capabilities used: repository and Git inspection, PowerShell and patch editing, strict TypeScript and Vite builds, local authenticated API and process control, Playwright/Chromium and axe scans, PNG inspection, and the project evidence collector. Skills used: brainstorming, writing-plans, test-driven-development, Vercel React best practices, Playwright E2E testing, systematic-debugging, verification-before-completion, and commit. Model, effort and mode were not human-confirmed.

The [sanitized pack](./submission/README.md) includes the recovered M6.5 turn and its NO-GO evidence. The collector excludes this still-open M7 turn until it has a completion record; after closure, regenerate before submission per the [collection guide](./collection.md). No private rollouts, runtime databases, test profiles, or logs are staged. No push, publication, release creation, or formal Test work.
