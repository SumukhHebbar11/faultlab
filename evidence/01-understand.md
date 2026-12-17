# Codex evidence — Stage 1: Understand

**Date:** 2026-12-17 (Asia/Kolkata) · **Scope:** Research and documentation only  
**Deliverables:** [Stage 1 findings](../docs/01-understand.md) · [Lifecycle and decision log](../docs/challenge-log.md)

## What Codex did

| Capability actually used | Evidence |
| --- | --- |
| Workspace and Git inspection through the terminal | Checked repository root, status, instructions, local date and remotes. A Git repository already existed with no commits and no configured remote; initialization was unnecessary. |
| Public source retrieval and synthesis | Used HTTP requests from the terminal (curl/Python/PowerShell), GitHub repository search to resolve similarly named projects, and upstream docs/READMEs for the findings below. Documented capabilities were compared, not independently tested. |
| Markdown editing and local verification | Created three Markdown deliverables with the patch tool and checked local document integrity through the terminal. Used the brainstorming skill for scope/alternative analysis, write-page for the requested format, and verification-before-completion for the handoff checks. |

**Model:** GPT-6.2 Sol · **Reasoning effort:** High · **Mode:** Agent (human-confirmed during Stage 2).  
**Human review outcome:** Conditional GO.  
**Not performed:** No user interviews, competitor benchmark or hands-on product comparison, Playwright execution, implementation, or remote publication. No runtime outcomes are claimed. Competition context comes from the user brief; organizer terms were not independently checked here.

## Source register

All sources below were consulted on **2026-12-17**. Upstream documentation verifies what is documented, not availability in every version, plan, or environment. Gaps in the sources were not treated as proof that a feature does not exist.

### PW

**Playwright:** [Network routing and service workers](https://playwright.dev/docs/network), [BrowserContext routing/cache behavior](https://playwright.dev/docs/api/class-browsercontext#browser-context-route), [Route actions](https://playwright.dev/docs/api/class-route), [Request event semantics](https://playwright.dev/docs/api/class-request), [Page API: routing, events and screenshots](https://playwright.dev/docs/api/class-page#page-route), and [assertions](https://playwright.dev/docs/test-assertions). [Codegen](https://playwright.dev/docs/codegen), [UI Mode](https://playwright.dev/docs/test-ui-mode), and [Trace Viewer](https://playwright.dev/docs/trace-viewer-intro) establish workflow overlap. [Browser binaries](https://playwright.dev/docs/browsers), [context isolation](https://playwright.dev/docs/browser-contexts), and [authentication/storage](https://playwright.dev/docs/auth) establish deployment and storage constraints.

### CB

**Chaosbringer (`mizchi/chaosbringer`):** [Pinned README](https://github.com/mizchi/chaosbringer/blob/7733c0c3bbfdc976e7f4f3fa4bcc97c6e93a73b0/README.md) and [pinned recipe CLI docs](https://github.com/mizchi/chaosbringer/blob/7733c0c3bbfdc976e7f4f3fa4bcc97c6e93a73b0/docs/cookbook/recipe-cli.md): seeded browser faults, recipe verification, replay and regression overlap.

### RQ

**Requestly:** [HTTP Interceptor product reference](https://requestly.com/products/http-interceptor/), [interceptor repository](https://github.com/requestly/interceptor), [automation integration](https://github.com/requestly/requestly-automation), and [API Collection Runner](https://docs.requestly.com/api-client/collection-runner). API response assertions are not equivalent to asserting the target browser's UI.

### CD

**Chrome DevTools:** [Request Conditions](https://developer.chrome.com/docs/devtools/request-conditions), [Local Overrides](https://developer.chrome.com/docs/devtools/overrides), [Recorder overview](https://developer.chrome.com/docs/devtools/recorder), and [Recorder reference](https://developer.chrome.com/docs/devtools/recorder/reference) cover pattern-based throttling/blocking, overrides, step assertions and recorded-flow replay/export.

### CM

**Chaos Maker (`chaos-maker-dev/chaos-maker`):** [Pinned README](https://github.com/chaos-maker-dev/chaos-maker/blob/110bf7efef6c081c17463371c63653f79df04f4f/README.md): fault presets, browser framework adapters, fault events and deterministic stream fault replay.

### Other

**Cypress:** [`cy.intercept()`](https://docs.cypress.io/api/commands/intercept) and [retry-ability](https://docs.cypress.io/app/core-concepts/retry-ability). **Ghost Inspector:** [test editor](https://docs.ghostinspector.com/test-editor/), [cloud-synced codeless workflow](https://ghostinspector.com/features-non-coding/) and [results evidence](https://docs.ghostinspector.com/api/results/). **Adjacent tools:** [MSW docs](https://mswjs.io/docs/) and [Shopify Toxiproxy](https://github.com/Shopify/toxiproxy).

### Platform

[React with TypeScript](https://react.dev/learn/typescript), [Node.js HTTP server](https://nodejs.org/api/http.html), and MDN's [same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy) and [CORS guide](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) support the platform and origin constraints.

### Security

[Node.js listener binding](https://nodejs.org/api/net.html), [Playwright Chromium launch options](https://playwright.dev/docs/api/class-browsertype#browser-type-launch-option-chromium-sandbox), and [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) inform defensive choices. They do not establish a safe browser boundary for FaultLab; the boundary remains unverified.

## Decisions and unresolved issues

- **Verified:** The documented primitives and competitive overlap above. **Assumptions:** The chosen audience finds its existing workflow slow enough to switch, and the one-month scope is achievable after narrowing. **Proposed:** Approval gates and release targets in the [Stage 1 findings](../docs/01-understand.md#proposed-release-evidence-and-thresholds); [decision history](../docs/challenge-log.md#decision-history) records status.
- **Human confirmation:** Stage 1 was approved to proceed conditionally. The Stage 2 brief confirmed the audience, Windows 11 release scope and demo-only fallback; see the [decision log](../docs/challenge-log.md#decision-history). Organizer submission/evidence requirements still need confirmation before publication.
- **Still unverified:** Actual usability versus existing tools; sandboxed browser startup and local-origin confinement on the release host; runner correctness, repeatability, and evidence privacy. Stage 1 claims none of these as passed.
