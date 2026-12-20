# Developer-side adapter (v0.2.0)

Run a portable FaultLab scenario from your own test script against a **trusted, disposable local React preview**. The adapter does not start or communicate with the FaultLab controller, which remains bundled-demo-only. This is a source-checkout workflow, not a published package.

## Use the Local Applications workspace

Choose the trusted-local-application tour on the welcome screen or open **Local Applications** directly. The default fields describe the separate stock example. In **Basic**, change the project ID, GET endpoint, HTTP status and steps as needed. Use **Advanced** to edit the registered HTML entry path, expected fault count or detailed step settings. Select **Export scenario JSON** when ready. Re-exporting an unchanged draft preserves the revision. Exporting changes seals a new revision; both builds must use the same original file.

For the default example, place the downloaded file in the FaultLab checkout and run:

```powershell
node examples/adapter-stock/run.ts broken ./faultlab-scenario.json | Set-Content -Encoding ascii broken-result.json
node examples/adapter-stock/run.ts fixed ./faultlab-scenario.json | Set-Content -Encoding ascii fixed-result.json
```

Use **Open scenario JSON** if you have left the workspace, then import the two results in the corresponding Broken and Fixed slots. The results show reported confirmations, step outcomes and verdicts. The browser checks the scenario identity and report consistency, not authenticity. It does not upload files or add imported results to run history. Keep the JSON files if you want to reopen the comparison later.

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

Build your project normally. Your Node test script imports the adapter from the checked-out source, supplies an explicit inventory of local preview assets (one HTML entry, its built JS/CSS/media), and registers **one** synthetic JSON GET handler. It does not connect to Vite dev/HMR, a pre-existing server or a URL. A project with an existing GET implementation can call it **in process** with test dependencies and seeded inputs; the adapter passes only an abort signal, not arbitrary request metadata.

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

## Contract and result

- Both formats are versioned strict JSON (64 KiB input limit). The scenario SHA-256 digest covers the normalized v1 envelope, project, scenario/revision UUIDs, rule and ordered steps. The adapter verifies this before launch and again in the worker. A checksum binds content, not authorship. The report reader requires the original scenario and rejects mismatched identity, malformed rows, contradictory fault counts and inconsistent verdicts. It does not attest that an imported report came from a real run.
- One same-origin, exact, case-sensitive GET pathname matches only main-frame Fetch/XHR. Query values are ignored for matching and never passed to the handler or recorded. Supported synthetic statuses: 400, 401, 403, 404, 429, 500, 502, 503 and 504. Confirmation requires the same browser request's completed response, exact status, fixed bytes and cache directives. A transport failure is not an HTTP fault. Fault collection ends after the last executed step; already-admitted requests are drained within the run deadline. If Chromium does not report completion within five seconds of injection (observed when the preview discarded an unread error body), the adapter reports `FAULT_PROOF_FAILED` rather than counting the status alone.
- Steps use exact role/name or test IDs: click, fill (text/textarea explicitly marked `data-synthetic`, without an autocomplete attribute), visible, not visible and normalized text equality. Only the initial navigation is supported. No scripts, CSS/XPath, selectors for frames, uploads or authentication actions. Unmet required assertions stop subsequent steps; unexpected extra matches, missing proof, policy failure and uncertain cleanup are execution errors. Missing matches without a higher-priority error are inconclusive.
- Reports retain project/revision identity, the registered asset inventory digest, pinned browser version, ordinal step outcomes, bounded fault counts/timing, verdict and cleanup status. The build digest does not attest backend code or state. There are no URLs, raw text, query strings, headers, request or response bodies, screenshots, traces or console logs. Use a non-sensitive project ID and synthetic scenario data; the scenario itself contains authored locator text, expected text and fills.

## Trust and limits

Run only a project, build chain, dependencies and test entry point you already trust. The locally registered build assets and handler are trusted test code/data; an imported scenario is not. No external sites, authenticated sessions, production data, shared backends, developer-supplied origins, redirects or live dev servers are supported. A local handler can still have side effects: use isolated synthetic data and have it honor the supplied abort signal.

The adapter serves only the registered preview through Playwright interception. The Chromium origin is an ephemeral loopback address, and the accompanying HTTP listener only denies requests; it cannot forward anywhere. This avoids dialing an existing app listener or trusting a port that could be rebound. Each run uses a new sandboxed Chromium and fresh context (no saved profiles or service workers), under the Windows Job Object guardian. There is one run per developer process, a 60-second deadline, and no test retries. The process refuses further runs if it cannot verify cleanup. The preview is limited to 64 registered assets, 2 MiB per asset, 8 MiB total, 128 routed requests and a 64 KiB JSON endpoint response.

**Independent network confinement is unverified.** Browser routing and a deny-only HTTP listener do not establish OS-level egress control, including non-HTTP traffic. The sandbox and guardian protect different boundaries. Do not use this as a sandbox for untrusted projects; the [M6.5 NO-GO](../evidence/03-build-m6.5.md) for controller-driven URLs still applies.
