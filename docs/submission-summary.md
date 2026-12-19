# FaultLab — did the fix work under the same failure?

**Build with Codex · GeeksforGeeks × OpenAI**

[Public repository](https://github.com/SumukhHebbar11/faultlab) · [Runnable Windows source release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0) · [Setup](https://github.com/SumukhHebbar11/faultlab/blob/main/docs/installation.md) · [Eight-stage evidence](https://github.com/SumukhHebbar11/faultlab/tree/main/evidence) · [MIT](https://github.com/SumukhHebbar11/faultlab/blob/main/LICENSE)

A product catalogue keeps spinning after a service error. Did the fix improve what users see, or did the next request simply succeed? FaultLab answers that question with two real Chromium runs of one saved scenario. The **same 503** reaches the browser both times. Broken fails the feedback check. Fixed explains the outage and offers **Try again**. If the intended fault never occurs, passing UI checks alone cannot earn a pass.

## Try it

Use the named source ZIP and checksum on the release page. In **non-elevated PowerShell** (medium integrity) on Windows 11 x64, with Node 24.18.0 x64, npm 11.5.2 and the x64 .NET Framework v4 compiler, run these commands from the extracted source root:

~~~powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
npm.cmd run build
npm.cmd start -- 4175
~~~

Open **http://127.0.0.1:4175**. Choose **Start guided demo → Product catalogue**, load the 503 template and run **Broken**. Inspect the confirmed response, then choose **Fixed → Replay revision → Compare with source run**. [See the recorded comparison](https://github.com/SumukhHebbar11/faultlab/blob/main/evidence/05-review-artifacts/comparison.png).

## What the evidence shows

- Three bundled React examples and four fault types: HTTP error, transport abort, delayed response and response override. [Both variants were exercised for each fault](https://github.com/SumukhHebbar11/faultlab/blob/main/evidence/05-review-artifacts/fault-matrix.json).
- [Twenty distinct runs](https://github.com/SumukhHebbar11/faultlab/blob/main/evidence/05-review-artifacts/repeat-gate.json) on one revision produced ten expected Broken failures and ten Fixed passes, each with one confirmed 503. [Three negative controls](https://github.com/SumukhHebbar11/faultlab/blob/main/evidence/05-review-artifacts/missing-fault.json) passed their recovery assertion but stayed **INCONCLUSIVE**. These are fixture results, not a production reliability estimate.
- The [architecture](https://github.com/SumukhHebbar11/faultlab/blob/main/docs/architecture.md) separates the React console from a loopback controller and a disposable Playwright worker. The controller validates contracts, persists immutable revisions and arbitrates outcomes. A fixed gateway controls response timing. A Windows Job Object guardian checks process membership and integrity and verifies cleanup. The browser must provide fault evidence; configuration alone never counts.

## How Codex contributed

Codex compared existing tools, reviewed the plan, built the TypeScript and React workspaces, exercised real Chromium, diagnosed failed controls, reviewed verdict handling and prepared the release and CI. Human decisions set scope and authorized publication. The [sanitized evidence ZIP](https://raw.githubusercontent.com/SumukhHebbar11/faultlab/main/evidence-archive/faultlab-codex-evidence.zip) covers 18 sessions and 22 turns: 20 turns across the eight lifecycle stages (including three delegated reviews), followed by the stabilization audit and its authorized publication. The [turn table](../evidence/submission/turns.md) records counters, timings, tooling and commit references. Logged models were **GPT-6.2 Sol** (medium/high) and **GPT-6.3 Astra** (high/xhigh); the [model-selection record](../evidence/submission/model-selection.md) separates runtime labels from human decisions.

## Limits that matter

This is a local source distribution, not a hosted service. **Only bundled fixtures are supported**: [confinement experiments](https://github.com/SumukhHebbar11/faultlab/blob/main/evidence/03-build-m6.5.md) did not establish independent browser egress control. The [hosted Windows job](https://github.com/SumukhHebbar11/faultlab/actions/runs/50319586627) failed under high integrity.

The local Windows 11 audit passed 39/39 E2E cases. The downloaded release passed **6/7 on the first run and 7/7 in isolation**. One guided replay stopped with **EXECUTION ERROR** despite a confirmed fault and passing assertions. It was not counted as a fix, and the cause is still unconfirmed. The published archive retains a separate timing-sensitive crash-test assertion; the local correction passed ten paired crash checks. Independent-machine setup, Narrator speech and a four-person usability pilot remain unverified.
