# FaultLab

**Did the fix work, or did the fault stop happening?** FaultLab verifies frontend resilience in Chromium. Replay one saved test against two builds, inspect the actual request failure and see which user-facing expectation changed.

**Version note:** This tree is for the [v0.2.0-rc.1 source pre-release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.2.0-rc.1), not stable v0.2.0. The [published v0.1.0 ZIP](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0) is the bundled lab only. It does not include the tours, developer adapter or [post-fault pass rule](docs/user-guide.md#what-a-pass-proves). Its PASSED can describe preconditions alone. [Hosted Windows browser verification remains blocked](docs/testing.md#public-ci-and-the-release-host); local checks do not replace it.

| Where you run it | What you can verify |
| --- | --- |
| Windows console · both versions | Bundled React fixtures only. Four fault modes, live progress, local evidence, revision replay and comparison. |
| Developer-side adapter · **v0.2.0 candidate only** | A trusted local **built preview** with explicitly registered files and synthetic GET handlers. One fault-eligible GET, HTTP errors only. The console exchanges JSON, never connects to your app. |

[Release notes](docs/v0.2.0-release-notes.md) · [Download, verify and try the candidate](docs/v0.2.0-m10-acceptance.md) · [M8 Windows qualification](evidence/v0.2.0-m8-readiness.md)

![Demo Playground showing the bundled examples and Broken/Fixed variants](evidence/m7-screenshots/demo-playground.png)

## What it does

Explore a product catalogue, user profile, and analytics dashboard. Start from four templates or build a scenario for these fixtures using one exact GET path and ordered clicks, fills, visibility and text assertions. Watch progress, inspect fault proof and optional masked screenshots, replay immutable revisions, compare variants, and export sanitized JSON. Scenarios and run history persist locally.

| Fault | Browser behavior |
| --- | --- |
| HTTP error | Receives a synthetic error response, such as 503. |
| Connection abort | Request fails without an HTTP response. |
| Response delay | Waits while the gateway holds the fixture response before releasing its headers. |
| Response override | Receives supplied JSON or plain-text bytes, such as an invalid profile shape. |

## Install and run

For **v0.2.0-rc.1**, use the [named ZIP and SHA-256 checksum](docs/v0.2.0-m10-acceptance.md) or the exact tagged source. Downloading [v0.1.0](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0) will **not** get you this candidate. Both use **Windows 11 x64**, **Node.js 24.18.0 x64**, **npm 11.5.2** and the Windows x64 .NET Framework v4 C# compiler. Check the [prerequisites](docs/installation.md#prerequisites), then run from the source root in **non-elevated PowerShell**:

~~~powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
npm.cmd run build
npm.cmd start -- 4175
~~~

Open **http://127.0.0.1:4175**. See [Installation and troubleshooting](docs/installation.md) for prerequisite checks, development and browser caching.

## Try the broken-to-fixed demo

1. In the candidate choose **Explore independently** or open **Help** for Quick Tour (two paths) or Detailed Tour (13 chapters). Tours do not run tests. From **Demo Playground** choose **Product catalogue → Load HTTP 503 template**.
2. Leave **Broken** selected and choose **Run scenario**. In **Inspect evidence → Faults** check that the 503 completed, then in **Assertions** find the failed feedback check: the UI still says “Loading…”.
3. In the result's **Revision** section, select **Fixed** and choose **Replay revision**. The 503 should still be confirmed, but service-unavailable feedback and a **Try again** action should now appear.
4. Choose **Compare with source run**. Check the same revision ID and digest and one confirmed fault on each side. This verifies feedback and a visible button, **not** that clicking it restores data.
5. **Negative control, separate scenario:** open **Scenario Builder** for a new synthetic regression fixture. Choose **Advanced**, change **Exact GET endpoint** to `/never`, keep the Load click, set step 2 to **Visible** with **Exact test ID** `load`, and run. The check passes but zero faults are confirmed: **INCONCLUSIVE**.

![Reviewed comparison showing the same catalogue revision failing on Broken and passing on Fixed](evidence/05-review-artifacts/comparison.png)

## Try a trusted local application (candidate only)

Open **Local Applications** and leave the stock example unchanged. **Export scenario JSON**, then follow the [two PowerShell commands](docs/developer-adapter.md#use-the-local-applications-workspace) to run the separate included preview. Reopen the same file, import Broken and Fixed results, and check for **Reported FAILED → PASSED**. Reports are validated, not authenticated. Run only reviewed code with disposable synthetic data; the adapter is not an untrusted-code sandbox.

## Architecture, storage and testing

The React Router console is built with Vite and Tailwind. An Express controller uses strict TypeScript/Zod contracts, authenticated REST and SSE, versioned JSON storage and a supervised Playwright Chromium worker. A fixture-only gateway controls response holds; a Windows Job Object guardian manages process cleanup. See [Architecture](docs/architecture.md).

Local data lives in **%LOCALAPPDATA%\FaultLab** by default. [Storage and recovery](docs/03-local-storage.md) explains retention and backup; there is no permanent in-app per-run deletion.

After building, use `npm.cmd run test:release` for the focused Chromium gate or `npm.cmd run test:e2e` for the broader suite. See [Testing](docs/testing.md) for all commands and actual measurements.
See the [CI split and release-host requirements](docs/testing.md#public-ci-and-the-release-host). Hosted build and unit results cannot certify Windows browser execution. No external human usability testing has been conducted. Lint is not configured.

## Scope and project resources

No URL input, live backends, authentication, production targets or general network interception. Browser sandboxing and fixture routing do not establish independent network confinement. See [Security and limitations](SECURITY.md).

- [User guide](docs/user-guide.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
- [Build with Codex evidence across all eight stages](evidence/README.md) · [Stage 7 release record](docs/07-ship.md) · [Stage 8 automation](docs/08-automate.md)

FaultLab was built for the Build with Codex challenge. The evidence follows the project from research through release and automation, including failed checks and scope reductions. The original project is [MIT-licensed](LICENSE); see [third-party notices](THIRD-PARTY-NOTICES.md) for upstream terms.
