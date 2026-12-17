# Codex evidence — Stage 2: Plan

**Date:** 2026-12-17 (Asia/Kolkata) · **Scope:** Documentation and design review only  
**Deliverables:** [Technical plan](../docs/02-plan.md) · [Contributor instructions](../AGENTS.md) · [Lifecycle and decisions](../docs/challenge-log.md)  
**Stage 2 model, reasoning effort and mode:** Not recorded; no human confirmation supplied for this stage. Stage 1 metadata was supplied by the human and is recorded in the [Stage 1 evidence](./01-understand.md).

## Work performed

| Codex capability | Actual contribution |
| --- | --- |
| Terminal and repository context | Read the Stage 1 research/evidence and lifecycle records; checked instructions, Git status, date and remotes. |
| Upstream web research | Checked the source documentation below to refine browser-proxy limits, SSE authorization and reconnect design, the Node baseline and accessibility targets. These are documented capabilities, not local prototype results. |
| Markdown editing and local validation | Wrote the technical plan and contributor rules, updated Stage 1 metadata and lifecycle status, and checked document structure and internal links without installing dependencies or creating app files. |
| Delegated document review | A read-only reviewer flagged missing build handoffs and ambiguity between the healthy and missing-fault controls. Codex clarified both; the reviewer approved the revised plan. This was document review, not security testing or release validation. |

## Decisions and validation boundaries

- **Human-confirmed:** Conditional GO from Stage 1. Windows 11, React/TypeScript core, trusted local same-origin targets, one rule, no auth automation, production, mandatory cloud or AI, and bundled-demo-only fallback. The [decision log](../docs/challenge-log.md#decision-history) records the scope.
- **Proposed:** Local controller plus a worker per run; immutable revisions; strict verdict precedence; a response hold at the gateway rather than a delay before upstream dispatch; JSON and authenticated SSE. Detailed constraints and the seven milestones are in the [plan](../docs/02-plan.md).
- **No runtime validation:** No browser launch, confinement check, fault proof, setup test, run-replay test, accessibility evaluation or participant session was executed. Stage 3 is not authorized by this record. Until M1 proves confinement on Windows 11, user-supplied URLs are not eligible. If sandboxed execution, response hold or cleanup cannot be demonstrated, record the blocker and revisit scope instead of simulating success.

## Upstream references

Consulted on **2026-12-17**; see also the [Stage 1 source register](./01-understand.md#source-register).

- [Playwright Route API](https://playwright.dev/docs/api/class-route), [BrowserContext](https://playwright.dev/docs/api/class-browsercontext) and [BrowserType launch options](https://playwright.dev/docs/api/class-browsertype): route actions, redirect/header behavior, cache and sandbox defaults. [Chromium proxy documentation](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md): implicit bypass and fallback are relevant to the M1 confinement check. [Windows Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects): a candidate for supervised process-tree cleanup, not evidence of compatibility or egress control.
- [MDN SSE](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events) and [Fetch Metadata site header](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site): event framing/reconnect semantics and programmatic same-origin bootstrap checks.
- [Node release schedule](https://nodejs.org/en/about/previous-releases), [Vite guide](https://vite.dev/guide/) and [Playwright installation](https://playwright.dev/docs/intro): LTS recommendation and setup expectations; pin the tested combination in implementation. [WCAG 2.2](https://www.w3.org/TR/WCAG22/): accessibility criteria, not conformance evidence.
