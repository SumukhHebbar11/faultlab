# Developer-side adapter (v0.2.0)

Run a portable FaultLab scenario from your own test script against a **trusted, disposable local React preview**. The adapter does not start or communicate with the FaultLab controller, which remains bundled-demo-only. This is a source-checkout workflow, not a published package.

## Use the Local Applications workspace

After [building and starting the candidate](installation.md), open **Help → Quick Tour**, select the trusted local application path and choose **Start**, or open **Local Applications** directly. The default fields describe the separate stock example. Leave them unchanged for the first run. For a different preview use **Basic** for project ID, GET endpoint, HTTP status and steps; use **Advanced** for registered HTML entry path, expected fault count and detailed step settings. Select **Export scenario JSON**. Re-exporting an unchanged draft preserves the revision. Exporting changes seals a new revision; both builds must use the same original file.

For the default example, place the downloaded file in the FaultLab checkout as `faultlab-scenario.json`. Open a second non-elevated PowerShell there, with the same browser cache setting. Use fresh output names to avoid overwriting previous results. Keep these local files out of Git. Broken exits **1** for the expected assertion failure; check its JSON before proceeding. Fixed should exit **0**. Exit **2** is not a reproduced failure.

```powershell
node examples/adapter-stock/run.ts broken ./faultlab-scenario.json | Set-Content -Encoding ascii broken-result.json
node examples/adapter-stock/run.ts fixed ./faultlab-scenario.json | Set-Content -Encoding ascii fixed-result.json
```

Use **Open scenario JSON** if you have left the workspace. Wait for **Scenario revision opened.** Choose **Import Broken result JSON**, wait for **Broken result imported.**, then choose **Import Fixed result JSON**. File operations are serialized; do not submit both simultaneously. Check for **Reported FAILED → PASSED**, both confirmations and the changed step. The browser checks the scenario identity and report consistency, not authenticity. It does not upload files or add imported results to run history. Keep the JSON files if you want to reopen the comparison later.

## Try the complete replay

On non-elevated Windows 11 x64 with [Node 24.18.0 and npm 11.5.2](installation.md), from the FaultLab checkout:

```powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
node apps/local/src/runner/compile.ts

node examples/adapter-stock/run.ts baseline
node examples/adapter-stock/run.ts broken
node examples/adapter-stock/run.ts fixed
```

The example compiles a separate [Vite React project](../examples/adapter-stock/index.html) from its own entry point. It imports no FaultLab code in the browser. Only its local test script registers the built files and a seeded JSON GET handler.

| Invocation | Observed contract | Exit code |
| --- | --- | --- |
| baseline | No injection; the [healthy scenario](../examples/adapter-stock/healthy.json) expects **In stock**. A healthy baseline has no FaultLab verdict. | 0 |
| broken | Completed HTTP 503; [stock scenario](../examples/adapter-stock/stock.json) rejects the misleading **Sold out** message. `FAILED`, one confirmed match. | 1 (expected) |
| fixed | Same stock scenario bytes and 503; the UI now says **Unavailable. Try again.** `PASSED`, one confirmed match. | 0 |

Each command emits only one result JSON to standard output. To keep the result on Windows PowerShell, for example:

```powershell
node examples/adapter-stock/run.ts fixed | Set-Content -Encoding ascii fixed-result.json
npm.cmd run test:adapter
```

The test suite also runs the missing-fault control (`INCONCLUSIVE` even though the UI assertion passes), invalid input, route denial and cancellation. The example exits 2 for an inconclusive run or execution error. Keep local results out of Git unless reviewed.

## Use your project

**Preflight before comparing builds:**

1. Match the exported project ID, HTML path and primary GET to the registration. Inventory every referenced asset, including hashed chunks and CSS, from the current build. Register every other seeded read explicitly. TicketDesk uses stats plus 15 detail IDs: the full 16-path allowance.
2. Run a no-fault baseline with healthy expectations first. For `POLICY_DENIED`, compare the build inventory and all startup reads to the allowlist. Fix the trusted registration, not the policy. Do not point the controller at the preview.
3. A match with no confirmation is not a failure reproduction. For `FAULT_PROOF_FAILED`, check whether the client discards the error body. If an empty response is the intended contract, explicitly select it **before** establishing a new Broken baseline and keep it on Fixed. Never mix profiles or substitute an unconfirmed status.
4. Verify report version, cleanup, scenario identity, execution digest, distinct builds and the changed required post-fault assertion. Keep the same synthetic backend and seed; a missing fixture digest does not verify backend equivalence.

Build your project normally. Your Node test script imports the adapter from the checked-out source, supplies an explicit inventory of local preview assets (one HTML entry, its built JS/CSS/media), and registers **one fault-eligible** synthetic JSON GET handler plus any supporting GETs. It does not connect to Vite dev/HMR, a pre-existing server or a URL. A project with an existing GET implementation can call it **in process** with test dependencies and seeded inputs; the adapter passes only an abort signal, not arbitrary request metadata.

For sibling directories named `FaultLab` and `my-app`, put the following in your project's `faultlab-run.mjs`, adapting the built asset names and handler to your local preview:

```js
import { readFile, writeFile } from 'node:fs/promises'
import { parsePortableResult, readPortableFile, runPortableScenario } from '../FaultLab/apps/adapter/index.ts'

const scenario = await readPortableFile(new URL('./scenario.json', import.meta.url))
const project = {
  id: 'my-app',
  assets: [
    { pathname: '/', contentType: 'text/html', body: await readFile(new URL('./dist/index.html', import.meta.url)) },
    { pathname: '/assets/app.js', contentType: 'application/javascript',
      body: await readFile(new URL('./dist/assets/app.js', import.meta.url)) },
  ],
  endpoint: { pathname: '/api/stock', read: () => ({ status: 200, body: '{"stock":"In stock"}' }) },
}
const result = await runPortableScenario(scenario, project)
const wire = JSON.stringify(result, null, 2) + '\n'
await parsePortableResult(wire, scenario)
await writeFile(new URL('./faultlab-result.json', import.meta.url), wire, { flag: 'wx' })
process.exitCode = result.verdict?.kind === 'PASSED' ? 0 : 1
```

Run `npm.cmd run build` and then `node faultlab-run.mjs` in your project. Export from **Local Applications** as described above, or call `createPortableScenario({ projectId, entryPath, rule, fault, steps })` and save the returned value as JSON. Use [the sample](../examples/adapter-stock/stock.json) for field names and supported steps. Editing a draft and sealing it creates a new revision; if authoring in code, pass the existing scenario UUID as the second argument to keep it in the same scenario. Changing the build does not require editing or re-sealing the revision. Move or rename the previous result before replay if using the sample's exclusive output file.

## Supporting API reads

Only the trusted Node script can register dependencies. For example, replace the stock handler in the project above with these fields, where each read function calls your seeded implementation:

```js
endpoint: { pathname: '/api/tickets', read: readTickets },
supporting: [
  { pathname: '/api/stats', read: readStats },
  { pathname: '/api/tickets/TD-1042', read: readFirstTicket },
],
```

- Omit `supporting` for no other API reads. Register at most 16 distinct, query-free paths (up to 512 characters each). Use absolute paths with nonempty segments of ASCII letters, digits, dots, underscores, hyphens or tildes. No dot segments, escapes, patterns, parameters, trailing slash, duplicates or collisions with assets or the primary endpoint. Enumerate real seeded IDs; see the [TicketDesk registration](../evidence/v0.2.0-ticketdesk-replay/check.mjs).
- A supporting GET uses only its normal callback. It never increments fault counts, even if the scenario names it. Select the primary endpoint in the scenario to inject. The worker sends a validated handler index, never the browser URL. Responses are limited to a status (200 or 400–599) and a body up to 64 KiB. No redirect status or custom headers. Only same-origin main-frame Fetch/XHR GETs qualify.
- The default `errorBody: 'json'` injects the fixed JSON error. For a client that discards non-OK bodies, the developer can explicitly choose `errorBody: 'empty'` (zero bytes, `application/octet-stream`). This is a different execution configuration, not an automatic fallback. Establish the pre-fix failure with the same setting used for replay. Both require a completed browser request, matching status, type, no-store and exact body bytes.
- Optionally supply `fixtureDigest`, a lowercase SHA-256 of the trusted synthetic handler and seed inputs. Keep the same inputs for both builds. Changing callbacks or state without updating this field is **not** detected.

## Contract and result

- Both formats are versioned strict JSON (64 KiB input limit). The scenario SHA-256 digest covers the normalized v1 envelope, project, scenario/revision UUIDs, rule and ordered steps. The adapter verifies this before launch and again in the worker. A checksum binds content, not authorship. The report reader requires the original scenario and rejects mismatched identity, malformed rows, contradictory fault counts and inconsistent verdicts. It does not attest that an imported report came from a real run.
- One same-origin, exact, case-sensitive GET pathname matches only main-frame Fetch/XHR for injection. Primary query values are ignored for matching and never passed to the handler or recorded. Supporting requests with a query are denied. Supported synthetic statuses: 400, 401, 403, 404, 429, 500, 502, 503 and 504. A transport failure is not an HTTP fault. Fault collection ends after the last executed step; already-admitted requests are drained within the run deadline. If Chromium does not report completion within five seconds of injection (observed when the preview discarded an unread error body), the adapter reports `FAULT_PROOF_FAILED` rather than counting the status alone.
- Result **v3** leaves scenario v1 and the v2 execution digest unchanged. The reader recomputes that digest over policy, project, mode, pinned Chromium, primary path hash, sorted supporting path hashes, error body setting and optional fixture digest. Pin a replay with `await parsePortableResult(fixedWire, scenario, broken.executionDigest)`. Verify distinct builds and the same revision. Hashes do not authenticate reports or hide guessable paths.
- In fault mode, v3 requires [positive post-fault evidence](user-guide.md#what-a-pass-proves): a required visible/text check with its decisive poll starting after the final completed HTTP error. A passing precondition alone yields `NO_POST_FAULT_ASSERTION`. The reader checks timing, counts and exact verdict reason. Local Applications only reports improvement for two comparable v3 fault reports with a changed required post-fault check. Baseline mode is not a resilience pass. Historical v1 (no execution identity) and v2 results remain readable under their original rules; neither records sample timing or qualifies for improvement.
- Steps use exact role/name or test IDs: click, fill (text/textarea explicitly marked `data-synthetic`, without an autocomplete attribute), visible, not visible and normalized text equality. Only the initial navigation is supported. No scripts, CSS/XPath, selectors for frames, uploads or authentication actions. Unmet required assertions stop subsequent steps; unexpected extra matches, missing proof, policy failure and uncertain cleanup are execution errors. Missing matches without a higher-priority error are inconclusive.
- Reports retain project/revision identity, the registered asset inventory digest, pinned browser version, ordinal step outcomes, bounded fault counts/timing, verdict and cleanup status. The build digest does not attest backend code or state. There are no URLs, raw text, query strings, headers, request or response bodies, screenshots, traces or console logs. Use a non-sensitive project ID and synthetic scenario data; the scenario itself contains authored locator text, expected text and fills.

## Trust and limits

Run only a project, build chain, dependencies and test entry point you already trust. The locally registered build assets and handler are trusted test code/data; an imported scenario is not. No external sites, authenticated sessions, production data, shared backends, developer-supplied origins, redirects or live dev servers are supported. A local handler can still have side effects: use isolated synthetic data and have it honor the supplied abort signal.

The adapter serves only the registered preview through Playwright interception. The Chromium origin is an ephemeral loopback address, and the accompanying HTTP listener only denies requests; it cannot forward anywhere. This avoids dialing an existing app listener or trusting a port that could be rebound. Each run uses a new sandboxed Chromium and fresh context (no saved profiles or service workers), under the Windows Job Object guardian. There is one run per developer process, a 60-second deadline, and no test retries. The process refuses further runs if it cannot verify cleanup. The preview is limited to 64 registered assets, 2 MiB per asset, 8 MiB total, 128 routed requests and a 64 KiB JSON endpoint response.

**Independent network confinement is unverified.** Browser routing and a deny-only HTTP listener do not establish OS-level egress control, including non-HTTP traffic. The sandbox and guardian protect different boundaries. Do not use this as a sandbox for untrusted projects; the [M6.5 NO-GO](../evidence/03-build-m6.5.md) for controller-driven URLs still applies.
