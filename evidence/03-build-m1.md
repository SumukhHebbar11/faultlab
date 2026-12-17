# Stage 3 · M1 — Browser feasibility and security

**2026-12-17 · Windows 11 · CONDITIONAL GO for M2, bundled demo only.** Human authorization covers M1 only. The [approved plan](../docs/02-plan.md#7-implementation-roadmap-and-release-gates) allows this fallback. **Independent process-scoped egress: NOT VERIFIED. User URLs: disabled.** M2 requires a separate human decision. No publication or release claim.

## Reproduce

Tested source: `6b5f4f8` (gateway/toolchain `f9a1872`, prior records preserved in `31507ed`). Windows 11 Home Single Language 26H2 x64, build 26300.10253, standard medium-integrity session. Node 24.18.0, npm 11.5.2, TypeScript 7.0.2, Zod 4.6.7, Playwright 1.66.0, Chromium Headless Shell 160.0.8195.19 (revision 1259). Git 2.47.1.windows.1. Use the default Playwright cache and the Windows inbox x64 .NET Framework compiler (tested csc 14.8.10001.0). From the repository root, without elevation:

```powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
npm.cmd run typecheck
npm.cmd run build
npm.cmd ls --depth=1
npm.cmd run test:spike
```

Clean dependency install: 27 packages added, npm reported zero known vulnerabilities. Browser install reused the pinned download on final verification. Typecheck and build passed. **Final spike: 19 passed, 0 failed, 0 skipped, 37.948 s**, serial, no test retries. This is a local reinstall on one host, not M7 clean-machine verification. Setup also used `npm.cmd install --ignore-scripts --no-fund`, `npx.cmd --no-install tsc --init`, npm version lookups and `npm.cmd run pretest:spike`. Diagnostics used focused `node --test --test-name-pattern` runs, CDP capability checks, Windows OS/integrity and process queries, Git status/diff checks and local commits.

## What was exercised

- [Worker and browser](../apps/local/src/runner/browser.ts): a new Node worker, Chromium process, disposable profile, fresh nonpersistent context and [owned fixture](../tests/fixtures/site.ts) per run. Browser launch alone took **86.7–97.7 ms** across 12 runs. Explicit `chromiumSandbox: true`; automation reporting enabled to inspect actual flags, rejecting no-sandbox, single-process, disabled GPU sandbox or disabled web security. Windows confirmed job membership and medium browser integrity (8192) vs untrusted sampled renderer (0) in all 12. This is runtime evidence, not an audit of every Chromium mitigation.
- [Gateway](../apps/local/src/runner/gateway.ts): Chromium HTTP proxy with implicit loopback bypass removed. A single-use marker binds method and exact URL; the gateway uses only its pre-bound numeric upstream, never resolves a supplied host and copies no request headers. The fixture recorded no marker, authorization or cookies. A synthetic Set-Cookie was not relayed. Stage 2 supersedes Stage 1's pre-dispatch delay: stream **after** holding headers and body, not a sleep before forwarding.
- [Browser probes](../apps/local/src/runner/browser.test.ts): one page load plus one API forward per hold, one API hit, unchanged bytes and completed HTTP 200 each time. Synthetic 503: browser response and completion, exact bytes and page text, zero upstream API hits. A real fetch against a nonexistent rule produced `missing` and no fault proof. Closing the gateway after navigation produced request failure, no HTTP status and no direct API hit.

### Measured response hold (ms)

| Run | Match → fixture | Fixture → headers ready | Ready → release | Ready → browser event | Ready → finished | Chromium requestStart → responseStart |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 5.94 | 0.63 | 755.52 | 758.79 | 758.97 | 761.61 |
| 2 | 6.35 | 0.94 | 755.63 | 758.90 | 759.04 | 762.51 |
| 3 | 4.50 | 3.20 | 752.01 | 754.65 | 754.78 | 758.70 |

First five columns use one worker monotonic clock at route, server, upstream response, release and correlated Playwright events. Last column uses Chromium's separate clock; do not subtract timestamps across clocks. Dispatch must take less than half the 750 ms fault (375 ms), **no early release**, no response before release, completion within 3 s of ready. Recheck the deadline after timer wakeups. Chromium's independent duration allows 1 ms for timing precision; it cannot override the strict gateway floor. These bounds distinguish a misplaced delay from scheduling overhead; they are not a performance SLA.

## Confinement checks

| Check | Observed result |
| --- | --- |
| [Admission and IPC](../apps/local/src/runner/protocol.ts) | PASS: strict demo-only input rejects local URLs, non-loopback URL fields, alternate paths to executables and arbitrary actions. A concurrent run was rejected. No URL switch or console API. |
| [Gateway and origin checks](../apps/local/src/runner/gateway.test.ts) | PASS: canonical numeric HTTP loopback only. Invalid ports, default port 80 (normalized away), reserved ports, userinfo, alternate spellings, hostname, IPv6, HTTPS and file inputs denied. TEST-NET was parser/HTTP request-target data sent only to our loopback gateway, **not** a browser or external probe. |
| HTTP hop | PASS: marked GET/HEAD allowed. Wrong Host, foreign authority/port, missing/replayed marker, origin-form target, POST, CONNECT and Upgrade denied. Same-origin and other-port redirects were replaced by 403 without Location or following; attachment response refused. |
| Browser channels | PASS for the owned cases: cross-origin fetch, image, frame, popup, beacon, EventSource and WebSocket blocked; registration returned no service worker, no worker or script hit. Redirect and attachment fetches yielded 403. Ten distinct denials, policy-error observation, **zero TCP connections** to the denied port. A separate positive control registered one connection. |
| Independent Windows egress | **NOT VERIFIED**: a Job Object governs lifetime, not sockets. Routing, proxy flags and the gateway cannot preclude paths outside that proxy. No independent per-process destination allowlist installed or demonstrated; no firewall changes, elevation or public probes. DNS, WebRTC/UDP, QUIC, speculative/background traffic and hostile content are not certified. |

**Scope reduction:** the worker itself creates its sole upstream and never accepts a user destination. Do not promote to trusted local targets until an independently enforceable process boundary permits only the gateway, including on gateway loss, and controlled negative channel tests pass. A separate approved Windows isolation experiment would be needed; this is not a blocker for the demo-only foundation.

## Cleanup and isolation

[Supervisor](../apps/local/src/runner/supervisor.ts) waits for [Windows Job Object](../apps/local/src/runner/Job.cs) assignment before browser launch. A separate helper holds the kill-on-close handle, checks ownership and token levels, terminates residual members and queries active count. The slot remains locked on uncertain cleanup. The helper is compiled locally, not shipped as a binary. No system-wide process-name kills. Launch/navigation budgets 10 s each, run watchdog 60 s, cleanup limit 5 s. Timeout probe shortened the watchdog to 250 ms at headers ready, not a full 60 s soak.

| Path | Cleanup ms | Result |
| --- | ---: | --- |
| Three completed holds | 1670.2 / 1673.3 / 1671.2 | Normal exits |
| Missing / 503 / isolation / policy / gateway loss | 79.1 / 221.1 / 1682.4 / 89.0 / 88.3 | Normal exits with distinct observations |
| Cancel / timeout | 77.9 / 1726.6 | Both acknowledged, no release observed |
| Worker killed / browser killed | 127.7 / 109.4 | One residual member at worker exit reaped by job; unexpected browser disconnect observed separately |

Each interruption followed a single fixture hit and ready event during a 5 s hold; no terminal fault proof was emitted. Cleanup includes final context shutdown or interruption through worker/helper exit, job accounting and temp removal. **12/12 jobs ended at zero active processes** (62 total process admissions). Post-run PowerShell checks found zero matching worker/helper/profile processes and zero run temp directories. This does not test controller restart or durable recovery.

Two sequential contexts at the **same origin on the same live backend** each started without cookie, local or session storage and proved writes succeeded; server counts continued 1 → 2. Separately, two fresh servers each returned 1 → 2 without a browser. No claim about resetting other applications.

## Engineering record

- M1-only choices: Node's built-in test runner and native TypeScript execution rather than adding a UI/E2E framework; minimal private Zod IPC, static synthetic page rather than the M7 demo, x64 C# bridge for Windows job/token APIs. No React, shared product schemas, full scenario/verdict engine or persistence.
- Test-first checks failed against the initial stubs. Legacy csc misparsed slash-separated paths; native paths fixed compilation. Initial browser probe failed because command-line inspection required explicit `--enable-automation`; added it, not a sandbox exception. First full run **15/17**: an uncleared channel timer caused worker escalation; double-disposal after intentional gateway loss threw. Cleared the timer and made disposal idempotent; both focused probes passed. Added Chromium-clock, missing-match, partial interruption and sink controls (initially red for absent observations/probe). Subsequent full suites passed **19/19** before and after the clean install; failed runs were not retried to obtain a pass.
- Codex used repository inspection, terminal/PowerShell, patch editing, npm, TypeScript, Playwright/CDP, Windows process/token checks and local Git. Skills: brainstorming and writing/executing plans against the human-approved handoff, TypeScript setup, test-driven development, security best practices, Playwright E2E testing, systematic debugging, verification before completion and commit. **Model, reasoning effort and mode: unconfirmed.**
- **Human review:** accept demo-only M1 and decide whether to authorize M2. No M2 work started. Organizer and publication decisions remain deferred.
