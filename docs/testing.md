# Testing FaultLab

**Unpublished v0.2.0:** use the commands below plus the [candidate additions](#v020-audit-regressions). For the clean Windows run and current counts see [M8](../evidence/v0.2.0-m8-readiness.md). Do not use the historical counts as candidate thresholds.

Use the [Windows setup](installation.md) and build first. The real-browser and compiled checks are Windows release-host checks; a hosted CI pass would not replace them. Test stores are isolated from the default application store. See [Stage 7 execution](../evidence/07-ship.md) for the fresh release validation. The project has no standalone lint script.

| Command | Coverage | Final Stage 5 result |
| --- | --- | --- |
| `npm.cmd run typecheck` | Strict Node, contracts and both React workspaces | Passed |
| `npm.cmd run build` | Compiled controller and guardian, both Vite bundles | Passed |
| `npm.cmd run test:unit` | Vitest: contract and revision validation, matcher/verdict/proof consistency, comparison, evidence constraints and retention | 41 passed (27 contract + 14 local) |
| `npm.cmd run test:integration` | Node test runner: real worker/browser, API, idempotency/cancel, storage and restart, containment and critical write failure | 32 passed |
| `npm.cmd run test:spike` | Real Chromium and gateway controls: sandbox samples, fixture policy, response hold and process cleanup | 19 passed |
| `node --test --test-concurrency=1 dist/apps/local/src/runner/scenario.integration.js` | Checks production-compiled worker path with the scenario controls | 24 passed |
| `npm.cmd run test:e2e` | Playwright on the built controller: routes, form, live monitor, evidence, replay, persistence, retention, layout and accessibility | 39 passed; zero retries |
| `npm.cmd run test:release` | Focused Playwright subset: guided flow, healthy variants, retry focus, fixture contract, four faults, missing-fault and repeated replay | 7 cases included in the 39 above; 7 passed separately in [Stage 6](../evidence/06-document.md) |
| `node --test scripts/collect-evidence.test.mjs` | Collector workspace filtering, prefix handling, stability and public projection | 1 passed |

Integration and spike pre-scripts compile the guardian. E2E uses one worker and zero retries. Run a focused regression with `npm.cmd run test:e2e -- tests/e2e/stage5-review.spec.ts --workers=1 --retries=0`; the release subset is not additional unique cases, and compiled scenario checks overlap source integration. The matrix/repeat rows are browser runs within tests, not independently named tests. Do not add those row counts to test totals.

## v0.2.0 audit regressions

The table above is historical. On this candidate also run `npm.cmd run test:adapter`, `node --test scripts/verify-release.test.mjs`, `npm.cmd audit --audit-level=high`, `node node_modules/typescript/bin/tsc -p experiments/v02` and `node --test experiments/v02/preview.probe.ts`. The last two are the separate synthetic feasibility control, not product support. The [audit regressions](../tests/e2e/audit.spec.ts) run within full E2E or via `npm.cmd run test:e2e -- tests/e2e/audit.spec.ts --workers=1 --retries=0`. They include the exact local draft, TicketDesk imports, same-template exits, precondition-only proof and comparison pickers. Use fresh stores, not a previous user's runs.

## Public CI and the release host

**Status: blocked.** [Windows CI](https://github.com/SumukhHebbar11/faultlab/actions/runs/50442519101) and [published-source verification](https://github.com/SumukhHebbar11/faultlab/actions/runs/50317551500) failed. The [hosted measurements](08-automate.md#where-to-run-the-guarded-checks) show a high-integrity parent (12288). Its worker inherits that token. The [guardian](../apps/local/src/runner/Job.cs) requires a sibling worker at 8192 **before** job assignment and the ready handshake. Without that handshake the browser cannot start a valid guarded run. Canonical scratch paths fixed a separate storage issue, not the token. Do not disable the sandbox, relax the token check, substitute an unguarded browser, or retry away a failed gate.

### Stable release qualification — two checks, neither optional

The [candidate workflow](../.github/workflows/ci.yml) defines separate checks. Hosted checks run the lockfile install, typecheck, build, unit, tooling and advisory checks independently of Chromium. They still use Windows because the build compiles the guardian and the verifier tests need Windows PowerShell. The separate browser job checks OS, architecture and token **before checkout**. On the current hosted pool expect a **failed preflight**, with integration, isolation, adapter, compiled, full and focused suites **not run**, never passed. A failed guard writes only sanitized outcome names. No continue-on-error, personal runner, new secrets or PR privilege escalation. The [v0.1.0 verifier](../.github/workflows/verify-release.yml) remains a separate historical workflow, not candidate coverage. See [Actions](https://github.com/SumukhHebbar11/faultlab/actions) for actual runs. A downloadable pre-release is not stable qualification.

**GitHub documentation checked 2026-12-21:**

- [Standard runners and privileges](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#administrative-privileges): Windows jobs run as administrators with UAC disabled. Standard Windows 11 labels are Arm64, not the supported x64 target; `windows-2025` is Server. Repository permissions do not set the OS token. A label swap or a child launched normally by that runner does not establish RID 8192.
- [Larger runners](https://docs.github.com/en/actions/reference/runners/larger-runners) include a partner Base Windows 11 Desktop image. [Custom images](https://docs.github.com/en/actions/how-tos/manage-runners/larger-runners/use-custom-images) support Windows x64 with organization/enterprise policy and runner administration. [Billing](https://docs.github.com/en/actions/concepts/runners/larger-runners) applies even for public jobs. Neither documents a guaranteed standard-user session or a workflow key to request medium integrity. This user-owned repo has no demonstrated qualifying pool. An organization could pilot one with isolated test identities and verify the **actual** token and job behavior; do not assume an image solves it.
- [Self-hosted security](https://docs.github.com/en/actions/reference/security/secure-use) and [ephemeral runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#ephemeral-runners): single-job registration limits reuse, not what hostile code can do during that job. Prefer a separate, access-controlled private verification project or offline disposable VM, not a runner accessible to public workflows. No public fork jobs, `pull_request_target` checkout of PR code, shared home, signing keys or writable upstream token. Do not repoint this public PR workflow at that pool.

**Practical release procedure:** keep both results against one reviewed full commit. Until a protected lane is provisioned, a maintainer can run the matrix below manually on a clean Windows 11 VM and retain a reviewed, sanitized record of source hash, OS/RID, browser, commands, all attempts and outcomes. This is local qualification only. A manual result cannot turn a missing or failed required Actions check green. A future migration must explicitly bind required checks to the same reviewed SHA, not the latest branch name or a PR-supplied status. No such infrastructure or branch rule was configured here.

**Qualification checklist for that protected environment:**

1. Keep hosted checkout, locked install, typecheck, build, unit, tooling, audit and release-asset verification. Require a separate protected browser job on the **same immutable SHA**. Never run unreviewed PR code on a persistent private runner. Provision a fresh Windows 11 x64 VM per reviewed SHA, UAC on, dedicated standard user, no credentials or shared user profile. Start the ephemeral runner in that user's normal session, not an elevated service. Use read-only permissions, pinned actions and canonical per-job scratch/cache directories. Destroy the VM afterward.
2. Before loading project code, fail closed if the VM, token or SHA does not match. In a trusted bootstrap, set `REVIEWED_SHA` to the approved full commit and check:

   ~~~powershell
   $os = Get-CimInstance Win32_OperatingSystem
   if ($os.ProductType -ne 1 -or [int]$os.BuildNumber -lt 22000 -or $env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { throw 'Windows 11 x64 required' }
   $groups = whoami.exe /groups /fo csv
   if ($LASTEXITCODE -or !($groups -match 'S-1-16-8192"')) { throw 'Medium integrity required' }
   $head = git rev-parse HEAD
   if ($LASTEXITCODE -or $head -ne $env:REVIEWED_SHA) { throw 'Revision mismatch' }
   ~~~

3. Follow [installation](installation.md), then run every command above on the candidate including adapter, compiled controls, full and focused Chromium. For the frozen package independently verify and extract the [exact archive](08-automate.md#repeat-release-verification) and run its own documented gate, not candidate code. Capture job assignment, browser RID 8192, sandboxed renderer ≤4096, denial and zero-member cleanup controls. Require success for **both** hosted and protected checks; a missing job, blocked runner, failure or skipped requirement is not success. Keep only sanitized outcomes.

## Interpreting crash cleanup

The table above is historical. The current spike suite has **20** cases. The [real browser test](../apps/local/src/runner/browser.test.ts) kills a worker during a live hold and still requires verified browser/renderer membership and integrity, partial observation without release or completed proof, zero final job members, and cleanup within five seconds. The guardian reports `exit total active remaining`: `remaining` (reported in Node as `reaped`) is sampled **before** job termination, not a count of processes the guardian killed. Chromium can exit first.

The [additional control](../apps/local/src/runner/guardian.test.ts) starts a [bounded synthetic descendant](../tests/guardian-worker.ts) only after job assignment. It waits for liveness, kills just the worker and requires `exit 2 0 1` from the real guardian. To exercise both after building, run `node --test --test-concurrency=1 --test-name-pattern=workerCrash apps/local/src/runner/browser.test.ts apps/local/src/runner/guardian.test.ts`. This diagnostic subset is not a substitute for the complete spike suite. The published v0.1.0 archive retains the original 19 tests.

## Reviewed measurements

The [final Stage 5 record](../evidence/05-review.md#final-windows-candidate) is for product/test commit `c0d25cf` (Windows 11 x64, Node 24.18.0, npm 11.5.2, Headless Shell 160.0.8195.19). [Findings](../evidence/05-review-findings.md) retain the earlier 36/39 pass and corrections; it is not the final result. [Stage 4](04-test.md) is the historical baseline; [Stage 6](../evidence/06-document.md) is a separate setup rerun, not a replacement for Stage 5.

- [Repeat ledger](../evidence/05-review-artifacts/repeat-gate.json): 10 Broken failures and 10 Fixed passes, distinct runs, one revision, and 1 expected / 1 matched / 1 confirmed 503 with verified cleanup each. Observed acceptance-to-finish times were 2,554–2,685 ms (Broken) and 995–1,056 ms (Fixed). These are observations, not benchmarks or disk-commit latency.
- [Missing-fault control](../evidence/05-review-artifacts/missing-fault.json): three passing recovery assertions with zero matches/confirmations were INCONCLUSIVE. Separate [fault matrix](../evidence/05-review-artifacts/fault-matrix.json) covered both variants for all four modes. [Deadline](../evidence/05-review-artifacts/watchdog.json) overrode confirmed proof and passing required assertions.
- Accessibility coverage included keyboard workflows, 96 responsive layout cells, and 24 axe scans without tagged violations in the Stage 5 exploration. Layout cells are not axe scans, and axe does not substitute for assistive-technology use. **Narrator speech verification, the four-person human usability pilot, and independent-machine setup remain incomplete.** See the [pilot protocol](04-usability-pilot.md).
