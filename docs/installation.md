# Installation and troubleshooting

## Prerequisites

- Windows 11 x64; Node.js **24.18.0 x64** and npm **11.5.2**. Verify with `node --version`, `node -p "process.arch"` and `npm.cmd --version`. Other systems are unverified; the build requires Windows x64.
- Use a **non-elevated, medium-integrity** PowerShell session. Check `whoami.exe /groups | Select-String 'S-1-16-'` for `S-1-16-8192`. A high-integrity administrator shell can build the app but cannot run guarded scenarios. Open a normal terminal instead; do not change UAC, the guardian or Chromium sandbox settings.
- Windows **.NET Framework v4** runtime and its x64 C# compiler, not Visual Studio or a modern .NET SDK. Check with `Test-Path (Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe')`. If missing, repair the Windows component through the normal OS/IT process.
- Network access to provision the npm dependencies and pinned Playwright browser, or pre-provisioned matching caches.

## Build and start

- **Candidate v0.2.0 (unpublished):** use the reviewed local checkout or extract a complete archive of that commit into an empty directory. Confirm `apps/adapter/index.ts` and `examples/adapter-stock/run.ts` exist. Run from the directory containing the root `package-lock.json`. For a clean evaluation, set `$env:FAULTLAB_DATA_DIR = Join-Path $env:TEMP ('faultlab-' + [guid]::NewGuid())` in the startup terminal. This keeps old history separate. Use a fresh console browser profile to see the welcome screen, or open **Help**.
- **Published v0.1.0:** download and extract `faultlab-v0.1.0-source.zip` from the [release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0). Compare `(Get-FileHash .\faultlab-v0.1.0-source.zip -Algorithm SHA256).Hash` with the published `SHA256SUMS.txt` first. It is the bundled lab, not the adapter or tours.

Both versions are source-only. Windows Server, Windows on Arm, Linux, WSL and macOS are not supported release hosts. The PowerShell commands below require neither an elevated terminal nor a global Playwright install.

In PowerShell from the source root:

~~~powershell
npm.cmd ci --no-fund
npx.cmd --no-install playwright install chromium --only-shell
npm.cmd run build
npm.cmd start -- 4175
~~~

Go to **http://127.0.0.1:4175**. The production build compiles the controller and Windows guardian and bundles both React apps. The default port is 4175. Leave the terminal open; Ctrl+C requests normal shutdown.

`npm.cmd run dev` starts the console's Vite UI only, normally at **http://127.0.0.1:5173**. It does not proxy the controller, so routes that require live service data cannot run scenarios there. Rebuild and use the controller for the full workflow. `npm.cmd run preview` serves only the static bundle, normally at **http://127.0.0.1:4173**. If that port is occupied, run `npm.cmd run preview -w @faultlab/web -- --port 43822` and use the alternate loopback URL.

## Browser cache, ports and storage

Playwright **1.66.0** pins Chromium Headless Shell **160.0.8195.19**, revision **1259**. Windows normally caches browsers in **%LOCALAPPDATA%\ms-playwright**. For isolation, set an absolute `PLAYWRIGHT_BROWSERS_PATH` before both installing and starting; the controller resolves the path for the worker. Settings checks file presence, not launch readiness. Reinstall the pinned shell into the intended cache if missing; don't substitute system Chrome or purge a shared cache.

If a port is occupied, stop only a known instance you own or choose an unused port, e.g. `npm.cmd start -- 43821`. Use the exact **127.0.0.1** address, not localhost. Allowed controller ports are 1024–65535; Chromium tests use 4174 and some review specs use 4177. The default store is **%LOCALAPPDATA%\FaultLab**. `FAULTLAB_DATA_DIR` lets you start with a separate private local directory. Changing ports does not bypass the writer lease.

| Symptom | Action |
| --- | --- |
| PowerShell rejects a script shim | Use the documented `npm.cmd` and `npx.cmd` commands. |
| Missing native npm binding | Stop the app and repeat the locked install on x64 Windows. Don't regenerate the lockfile or download individual DLLs. |
| Compiled controller/guardian not found | Finish the production build before startup or E2E. Check the compiler path. |
| Vite shows an unavailable session | Open the controller URL for live data and execution. |
| Browser missing or fails to launch | Confirm cache, version and host policy. Never disable sandboxing as a workaround. |
| Store busy or invalid | Stop the owning controller. Resolve permissions/free space; back up the whole store before restoring a known-good copy or using a new directory. |
| Interrupted run after restart | The admitted run is recorded as EXECUTION ERROR / INTERRUPTED. It is not replayed. |
| Optional evidence missing | Check the diagnostic status. Missing evidence does not automatically mean an assertion failed. |

Use **Settings** to clear completed-run diagnostics. For disposable verification data, remove only an exact directory you created after its owning processes have exited; do not sweep system temp for abandoned profiles. See [Storage and recovery](03-local-storage.md) and [clean-checkout evidence](../evidence/06-document.md). Verification used the existing Windows host, not an independent machine.
