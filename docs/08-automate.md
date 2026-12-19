# Stage 8 — Automate

Stage 8 automates verification for the existing bundled-fixture release. It adds no supported targets, runtime features, network access, or security exceptions. Windows 11 x64 remains the supported release host. GitHub's `windows-2025` image is Windows Server 2025; hosted results complement, not replace, the release-host tests.

## Continuous integration

[Windows CI](../.github/workflows/ci.yml) runs on pushes to `main`, pull requests, and manual dispatch. It uses the repository's pinned x64 Node/npm, installs from the lockfile, and provisions the pinned Chromium Headless Shell in a disposable runner directory. It runs type checking, the production build, unit and integration suites, browser and compiled controls, full E2E and focused release checks (one worker, zero retries). **Lint is not configured.**

The job also tests the evidence collector on generated fake rollouts, tests the archive verifier on synthetic packages, and audits the locked dependency graph with `npm audit --audit-level=high`. The audit reports lower severities without failing solely on them; high/critical issues or an audit error fail the check. Audit results reflect the registry at execution time.

Workflows use read-only repository permissions, full action SHA pins, bounded runtimes and concurrency controls. Checkout credentials are not persisted. CI does not consume repository secrets, private rollouts, real application stores or a shared browser cache. The only failure upload is a seven-day text file of fixed check names and allowlisted step outcomes; no raw log, trace, screenshot, state or environment dump is uploaded.

**Observed hosted limitation:** The runner's default temporary path did not match its native path. CI now gives the tests a fresh canonical temporary directory outside the checkout; FaultLab's storage checks are unchanged. The hosted process still runs at Windows high integrity (RID 12288), while the guardian requires a medium-integrity worker (RID 8192). Guardian-dependent failures remain visible and fail the check. No elevation, integrity, sandbox, or job policy is altered to obtain a passing result. Verify on the supported host as described in [Testing](testing.md).

## Where to run the guarded checks

[GitHub documents](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#administrative-privileges) that its hosted Windows VMs run as administrators with UAC disabled. The [public finalizer commit's job](https://github.com/SumukhHebbar11/faultlab/actions/runs/50319586627/job/155218657513) again logged RID 12288. A different scratch directory fixed storage startup, not the token. Read-only repository permissions limit GitHub access, not Windows process integrity. Changing the runner label alone is not proof of a medium-integrity session.

The supported path is the full [Windows 11 setup](installation.md) and [test matrix](testing.md) in a normal medium-integrity session. For future automation, use a disposable, isolated Windows 11 x64 machine with a standard user and a trusted, reviewed revision. Verify RID 8192, job assignment, browser and renderer integrity and every gate there before relying on it. Do not attach a persistent personal machine to public pull-request jobs. No such runner was provisioned or validated. Hosted build, unit, tooling and archive results are useful individually; they do **not** turn failed jobs into passes.

## Repeat release verification

Manually run [Verify published v0.1.0](../.github/workflows/verify-release.yml) from `main` in [GitHub Actions](https://github.com/SumukhHebbar11/faultlab/actions). The workflow checks that the tag still points to the approved commit, downloads the public source ZIP and checksum, verifies the SHA-256 and every regular file against the committed tree, and rejects missing, unexpected or changed files. Only then does it extract into a fresh directory, install from the archive's lockfile, provision Chromium, type-check, build, start the compiled console via Playwright, and run the focused release suite. The workflow cannot publish a release, change the tag or replace an asset.

To repeat locally, use the [Windows 11 prerequisites](installation.md), run from the repository root with the release commit available, and choose a new destination. The verifier does not run anything from the archive:

~~~powershell
$commit = '62130e043b629a77742dbaf4c903b4abcbc19a07'
git rev-parse 'refs/tags/v0.1.0^{commit}' # Must equal $commit
$url = 'https://github.com/SumukhHebbar11/faultlab/releases/download/v0.1.0'
$scratch = Join-Path $env:TEMP ('faultlab-release-' + [guid]::NewGuid())
New-Item -ItemType Directory $scratch | Out-Null
$zip = Join-Path $scratch 'faultlab-v0.1.0-source.zip'
$sums = Join-Path $scratch 'SHA256SUMS.txt'
$source = Join-Path $scratch 'source'
Invoke-WebRequest "$url/faultlab-v0.1.0-source.zip" -OutFile $zip
Invoke-WebRequest "$url/SHA256SUMS.txt" -OutFile $sums
./scripts/verify-release.ps1 -Archive $zip -Checksums $sums -Commit $commit -ArchiveRoot 'faultlab-v0.1.0' -Destination $source
~~~

After verification succeeds, change into the extracted source, follow the [documented locked install and build](installation.md#build-and-start), and run `npm.cmd run test:release -- --workers=1 --retries=0` instead of starting a second instance. For a local check with a fresh browser cache, set `PLAYWRIGHT_BROWSERS_PATH` to an absolute directory under the scratch directory before provisioning. The tests use isolated stores and the existing loopback policy.

## Reuse in Codex

Start a Codex chat at this repository's root and invoke `$faultlab-maintenance`, the [repository-local skill](../.agents/skills/faultlab-maintenance/SKILL.md). If it isn't shown in an already-open chat's skill picker, start a fresh repo-root chat or point Codex at its `SKILL.md`. Availability of the skill is not permission to publish, alter tags, or expand target scope.

See [Stage 8 evidence](../evidence/08-automate.md) for actual runs and results, and the [submission index](../evidence/README.md) for all eight stages.
