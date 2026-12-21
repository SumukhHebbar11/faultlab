# FaultLab

**Break it before your users do.**

**Version note:** This checkout is the unreleased v0.2.0 candidate. The [published v0.1.0 ZIP](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0) is the bundled lab only. It does not include the tours, developer adapter or [post-fault pass rule](docs/user-guide.md#what-a-pass-proves). Its PASSED can describe preconditions alone. [Public Windows checks are failing](docs/testing.md#public-ci-and-the-release-host); passing local checks do not replace them.

A happy-path frontend can leave users with a spinner or a misleading empty state when a request fails. FaultLab is an interactive, local-first frontend resilience lab. It runs bundled React fixtures in real Chromium, confirms what happened to a request, and checks what the user sees.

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

Clone the repository or extract the source ZIP from the [v0.1.0 release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0). Use **Windows 11 x64**, **Node.js 24.18.0 x64**, **npm 11.5.2** and the Windows x64 .NET Framework v4 C# compiler. Run from the source root in **non-elevated PowerShell** (medium integrity, not Run as administrator):

~~~powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
npm.cmd run build
npm.cmd start -- 4175
~~~

Open **http://127.0.0.1:4175**. See [Installation and troubleshooting](docs/installation.md) for prerequisite checks, development and browser caching.

## Try the broken-to-fixed demo

1. From **Dashboard → Start guided demo**, choose **Product catalogue** and load the HTTP 503 template.
2. Leave **Broken** selected and choose **Run scenario**. Inspect the confirmed 503 and the failing feedback assertion.
3. In the result's **Revision** section, select **Fixed** and choose **Replay revision**. The 503 should still be confirmed, but service-unavailable feedback and a **Try again** action should now appear.
4. Choose **Compare with source run**. A verified fix applies to this scenario revision and these conditions, not the overall application.

![Reviewed comparison showing the same catalogue revision failing on Broken and passing on Fixed](evidence/05-review-artifacts/comparison.png)

## Architecture, storage and testing

The React Router console is built with Vite and Tailwind. An Express controller uses strict TypeScript/Zod contracts, authenticated REST and SSE, versioned JSON storage and a supervised Playwright Chromium worker. A fixture-only gateway controls response holds; a Windows Job Object guardian manages process cleanup. See [Architecture](docs/architecture.md).

Local data lives in **%LOCALAPPDATA%\FaultLab** by default. [Storage and recovery](docs/03-local-storage.md) explains retention and backup; there is no permanent in-app per-run deletion.

After building, use `npm.cmd run test:release` for the focused Chromium gate or `npm.cmd run test:e2e` for the broader suite. See [Testing](docs/testing.md) for all commands and actual measurements.
The [Windows CI and manual release verification](docs/08-automate.md) repeat these checks on GitHub Actions. Lint is not configured.

## Scope and project resources

FaultLab does **not** run arbitrary websites or developer-provided apps. Browser sandboxing and fixture routing do not establish independent network confinement. This is not a comprehensive security test suite. See [Security and limitations](SECURITY.md).

- [User guide](docs/user-guide.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
- [Build with Codex evidence across all eight stages](evidence/README.md) · [Stage 7 release record](docs/07-ship.md) · [Stage 8 automation](docs/08-automate.md)

FaultLab was built for the Build with Codex challenge. The evidence follows the project from research through release and automation, including failed checks and scope reductions. The original project is [MIT-licensed](LICENSE); see [third-party notices](THIRD-PARTY-NOTICES.md) for upstream terms.
