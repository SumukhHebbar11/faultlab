# Stage 3 · M2 — React foundation and shared contracts

**2026-12-17 · Windows 11 · CONDITIONAL GO for M3, bundled demo only.** The human approved M1 with the demo-only restriction, approved the collector, and authorized M2 exclusively. M3 was not started. Independent Chromium egress confinement remains **not verified**, and user-supplied targets remain **disabled**.

## What changed

- [React shell](../apps/web/src/app/shell.tsx) and [router](../apps/web/src/app/router.tsx): Dashboard (`/`), Scenario Builder (`/scenarios/new`, `/scenarios/:id/edit`), Scenario Library (`/scenarios`), Test Runs (`/runs`, `/runs/:id`), Evidence Explorer (`/evidence`), Comparison (`/compare`), Demo Playground (`/demo`), Settings (`/settings`), and a not-found state. Module pages state which functions are not connected; none edits, saves, executes, or makes up records.
- [Design tokens](../apps/web/src/styles.css), [shadcn primitives](../apps/web/src/components/ui/), and [theme switch](../apps/web/src/app/theme.tsx): compact menu, headings and breadcrumbs, focus and reduced-motion styles, semantic colors, empty and loading states, recoverable route errors. The theme starts with the OS setting; only an explicit appearance choice is stored locally. The initial console has no API, runner connection, external font, CDN, telemetry, or network target input.
- [Scenario contracts](../packages/contracts/src/scenario.ts): strict demo-only target, canonical rooted case-sensitive GET rule with a bounded match count, four discriminated fault configurations, allowlisted exact locators, click/fill actions, visible/notVisible/textEquals assertions, unique ordered step IDs, required assertion, immutable revisions and SHA-256 digest verification. The demo variant/build label are run inputs, not revision contents. Resolving actual DOM locators, detecting credential fields at runtime, matching, and injecting faults remain runner work.
- [Run and evidence contracts](../packages/contracts/src/run.ts) and [settings](../packages/contracts/src/settings.ts): versioned active/terminal snapshots and progress events, reason-coded verdicts, fault-proof and step observations, bounded metadata and retention settings. HTTP responses, transport failures, and denial are separate observations. A non-error pass/fail record requires the exact match and confirmation count. That schema invariant does not compute a verdict or prove that a fault fired. Payloads have no raw URL/query, header, body, credential, or arbitrary-action fields; runtime collection and redaction are not implemented here.
- M1 worker, gateway, fixture, and test files were unchanged. No approved dependency version from M1 changed, and the web workspace does not import the runner.

## Reproduce and observed results

Windows 11 x64 26H2, build 26300.10253; Node 24.18.0; npm 11.5.2; TypeScript 7.0.2; React 19.3.1; Vite 8.4.4; Tailwind 4.3.5; React Router 7.18.8; Zod 4.6.7; Vitest 5.1.2; Playwright 1.66.0, pinned Chromium Headless Shell 160.0.8195.19; @axe-core/playwright 4.14.1.

| Command | Result |
| --- | --- |
| `npm.cmd ci --no-fund`; `npx.cmd --no-install playwright install chromium --only-shell` | Clean lockfile install added 133 packages, zero known vulnerabilities reported by npm. Pinned Chromium shell was available. |
| `npm.cmd run typecheck`; `npm.cmd run build` | Both passed. Windows helper and production web bundle built. |
| `npm.cmd run test:unit` | **11 passed**, covering scenario bounds, unsupported actions/targets, UTF-8 override limits, digest verification, strict versioning, run consistency, and evidence shape/budgets. |
| `npm.cmd run test:spike` | **19 passed, 0 failed/skipped**, 39.14 s. All 12 reported jobs ended at zero active processes; denial sink saw zero connections. A follow-up check found zero named M1 worker/profile processes and zero M1 temp directories. |
| `npm.cmd run test:e2e` | **6 passed**, 17.6 s, no retries. Built-app navigation and reload for all eight primary routes; edit/run details, comparison query URL and not-found; theme persistence; keyboard/focus; 320 CSS px reflow; route loading and recovery after a deliberately failed chunk; screenshots and axe scans. |
| `node --test scripts/collect-evidence.test.mjs` | **1 passed**: exact-workspace filtering, private snapshot updates, no duplicate turns or raw public data. |
| `node scripts/collect-evidence.mjs` | **3 sessions with completed turns** in the public pack. The active M2 turn was captured only as available in the ignored private snapshot; a completed-turn entry, counters, and reviewed association are pending the post-turn collection pass. |

Run E2E against the production build **before** starting a separate preview for this workspace; Vite prevents concurrent preview instances. Then `npm.cmd run preview` serves [the local console](http://127.0.0.1:4173/). A fresh sandboxed Chromium smoke check observed HTTP 200 and the title “Dashboard · FaultLab”; the listening socket was only `127.0.0.1:4173`.

### Browser and accessibility evidence

- No page exceptions, console errors, failed requests, HTTP error responses, or requests to another origin in the normal navigation smoke. The recovery case separately induced a single failed route download on purpose.
- Verified visible keyboard focus on the skip link, skip-to-main, focus on route changes, active navigation labels, compact menu opening/dismissal and Escape focus return, and keyboard theme switching. No horizontal document overflow across all primary routes at 320 CSS px or on the Dashboard at 768, 1280, and 1440 CSS px. The compact test ran with reduced motion requested.
- **Zero axe violations** in 16 desktop scans (eight routes × two themes, selected WCAG 2.0/2.1/2.2 A/AA tags). This is automated coverage, not WCAG conformance certification. Windows Narrator and other browsers were not evaluated.
- Captured the actual built app, with no run data seeded: [1440 × 960 dark](./m2-screenshots/dashboard-dark.png), [1440 × 960 light](./m2-screenshots/dashboard-light.png), [320 CSS px compact](./m2-screenshots/dashboard-compact.png). All three captures were visually inspected.

## Engineering and Codex record

- Test-first runs went red for missing contracts and for the missing Dashboard heading in a blank Vite build. A later digest test went red for the missing verification entry point. A version diagnostic initially surfaced a union discriminator error; the version envelope now validates before the phase/event discriminator. Vitest initially discovered emitted tests after a root build; the final command scopes it to the contracts workspace.
- Incremental lockfile generation omitted Vite’s Windows native binding. Regenerating the lockfile from the workspace manifests without an existing install populated the platform entries; clean `npm ci` then worked without a Windows-only direct dependency. A preview already running on a different port blocked the test server via Vite’s project lock. Stopping the owned preview allowed the suite to run without bypassing the lock or retrying tests.
- Codex capabilities used: repository and dependency inspection, PowerShell, patch editing, npm/TypeScript/Vite tooling, automated Chromium, axe accessibility scans, screenshot capture and visual inspection, evidence recovery, and local Git. Skills applied: brainstorming and writing plans against the approved design, Vercel React best practices, shadcn, UI/UX Pro Max, web design guidelines, test-driven development, Playwright E2E testing, systematic debugging, verification before completion, and commit.
- Local commits: `2bf443f` preserves the approved collector; `01388a6c07449d09ccb8df8ffe3c3cae4e73ce62` is the tested implementation. No push, release, or publication. Raw captures from Codex and Playwright output directories remain ignored; only the three reviewed app screenshots are included.
- **Model, reasoning effort, and mode: not human-confirmed.** The [collection guide](./collection.md) distinguishes runtime telemetry from human confirmation and documents regeneration after the final turn closes.

**Handoff:** M2 is ready for human review. M3 may proceed only with explicit authorization and against the bundled demo. The UI does not yet author or run scenarios, capture real run evidence, compare builds, persist product records, or verify the guided demo.
