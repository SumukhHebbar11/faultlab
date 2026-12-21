# Implemented architecture

This describes the bundled architecture reviewed at `c0d25cf` with the local v0.2.0 routing and verdict changes noted below. The [review](05-review.md) records why some [planned](02-plan.md) endpoints and policies did not ship.

~~~mermaid
flowchart LR
  U["React console"] -->|"Same-origin REST and authenticated SSE"| C["Node.js / Express controller"]
  C -->|"Versioned JSON and optional PNG"| S["Local store"]
  C -->|"Bounded, validated IPC"| W["Playwright worker"]
  J["Windows Job Object guardian"] -->|"Assigns and reaps worker tree"| W
  W -->|"Fresh sandboxed browser"| B["Chromium"]
  B -->|"Bundled page and allowed fixture traffic"| G["Fixture-only loopback gateway"]
  G -->|"Fixed upstream; no redirect forwarding"| D["Synthetic React fixture and data"]
~~~

## Workspaces and interfaces

- [Console](../apps/web/src/app/router.tsx): React Router browser-history routes cover Dashboard, Scenario Builder/Library, Test Runs and monitor, Evidence Explorer, Comparison, Demo Playground, Local Applications and Settings. Help captures the originating editor or comparison in memory. One temporary history entry holds tour navigation; a distinct preview subtree keeps same-route returns from reusing preview defaults. No drafts or reports go in history state. Lazy route boundaries provide recovery. Monitored progress is distinct from final persisted evidence.
- [Controller](../apps/local/src/api/server.ts): owns admission and the single run slot, input validation, idempotency, authorization, cancellation, verdicts and persistence. Serves compiled console assets on exact loopback. The session bootstrap issues a per-launch token, supplied in a header for REST, fetch-based SSE and artifact reads. Settings changes/cleanup use POST, not a PATCH/DELETE API.
- [Contracts](../packages/contracts/src/): versioned strict TypeScript/Zod schemas shared by browser and controller. Browser modules do not import filesystem, Node or Playwright code. [IPC](../apps/local/src/runner/protocol.ts) is separately validated; the worker reports observations, not a verdict.
- [Demo](../apps/demo/src/main.tsx): independent bundled React fixtures with fixed synthetic data and accessible locators. The playground can explain implementations, but displayed source is not executable scenario input.

## Execution, fault proof and results

~~~mermaid
flowchart TD
  A["Validate and persist admission"] --> B["Guardian assigns worker before it starts"]
  B --> C["Launch sandboxed Chromium; install routing; navigate to fixture"]
  C --> D["Run ordered steps and collect request observations"]
  D --> E["Stop intake; drain admitted injections; optionally capture checkpoint"]
  E --> F["Reap worker and verify cleanup"]
  F --> G["Validate observations and compute verdict in controller"]
  G --> H["Commit terminal manifest"]
  H --> I["Publish terminal status; UI refetches persisted report"]
~~~

This is the successful control flow, not a promise that every cancelled or failed launch reaches capture. A critical commit failure suppresses terminal success and retains the busy slot. SSE has a bounded event ring and sequence-based resume; when the cursor has fallen out of the ring, the server resets from a snapshot. Disconnect and terminal both trigger refetch; neither resubmits execution. Controller event receipt time and worker network timing are different clocks.

- Match exact origin and pathname, main-frame fetch/XHR and GET. One rule per revision, within bounded match counts. The gateway serves fixed local upstream traffic and holds response headers for the response-delay mode. It is not a generic proxy.
- An HTTP error or override requires a correlated response and completion with expected status, type, cache policy and transient byte equality. An abort requires the expected failure with no response. A hold requires a one-use gateway ticket, monotonic header-ready/release observations, response and completion. Matching or configuring alone never counts.
- [Verdict precedence](../packages/contracts/src/verdict.ts): execution, policy, cleanup, malformed observations, extra matches or missing proof for a match are errors. A short count is INCONCLUSIVE / MISSING_FAULT. With full proof a required failure is FAILED and skips the suffix. Otherwise require a positive required post-fault pass or report INCONCLUSIVE / NO_POST_FAULT_ASSERTION.
- [Timing](../packages/contracts/src/timing.ts): the bundled `m7-temporal` runner and portable v3 record `sampleAt` immediately before the decisive DOM poll, on the same monotonic clock as their own network events. It must fall within its step. An overlapping success may be sampled again within the unchanged deadline; proof draining never changes sampling time. Compare strictly with the maximum of `finishedAt` or `failedAt` across all matches, not request order. A delay sample inside the proven hold is progress only. Only required visible/text successes qualify. Reports from earlier runners remain historical, not retroactively retimed. [Interpretation and limitations](user-guide.md#what-a-pass-proves).
- [Evidence](../apps/local/src/runner/evidence.ts) retains bounded, normalized observations and optional masked PNG at the last eligible checkpoint; it may be suppressed on error, stop, timing or in-flight traffic. Artifact requests are authorized by run and evidence ID, and length/digest are checked. Optional PNG failure is not a verdict. Exports use an allowlisted projection without image bytes.

## Identity, storage and Windows lifecycle

[Scenario identity](../packages/contracts/src/scenario.ts) hashes the validated canonical contract (ordered steps intact). All replays refer to an exact revision ID and digest. Editing creates a new revision and advances the head with stale-base rejection. Variant and build label are run inputs. [Comparison](../packages/contracts/src/comparison.ts) rechecks compatibility and proof; a same-variant outcome change is not a verified fix. Screenshots at different checkpoints are labeled accordingly.

A single writer leases the store with a Windows named pipe. It flushes a same-directory temporary file and replaces the target, not a multi-file transaction. Admitted-only runs recover as interrupted without automatic execution. Corrupt history can block admission; optional diagnostic retention does not erase runs or proof. See [Storage and recovery](03-local-storage.md).

The [guardian](../apps/local/src/runner/Job.cs) assigns the worker before sending start; kill-on-close and termination accounting cover its process tree. The [supervisor](../apps/local/src/runner/supervisor.ts) manages shutdown, escalation and uncertainty. Abrupt controller death is different from a verified reap: restart reports interruption, and a scratch profile may remain.

## Trade-offs

- A local single writer and one disposable worker make ordering and cleanup easier to reason about than distributed runners or a multi-writer database. In return there is no concurrent execution or shared analytics.
- Immutable contracts preserve replay identity; mutable labels would be convenient but cannot prove that the same assertions ran. Checksums protect consistency, not authorship or a malicious local rewrite.
- Bounded JSON, allowlisted diagnostics and PNGs avoid retaining headers, bodies and traces; troubleshooting has less raw detail. Screenshots supplement proof, never replace it.
- General proxy, arbitrary scripts, reusable authenticated browser profiles and developer URLs were excluded. The [M6.5 decision](../evidence/03-build-m6.5.md) rejected enabling developer targets when browser confinement was not established. Neither Chromium launch flags nor the gateway alone is an independent network boundary.
