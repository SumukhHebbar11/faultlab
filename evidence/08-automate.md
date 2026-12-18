# Stage 8 — Automate evidence

**Verdict: CONDITIONAL GO for the automation as a verification aid.** Its workflows ran and the released package is verified and runnable on the supported host. Neither the hosted browser gate nor the fresh Windows 11 all-gates result is green.

The human authorized Windows CI, read-only release verification, a repository-local Codex skill, a commit and push to the approved public repository, execution on GitHub Actions, and finalization of the sanitized evidence. The published v0.1.0 tag and assets must not change. No product expansion, weaker containment or submission form is authorized.

- [Automation and repeat commands](../docs/08-automate.md) · [All stages](README.md) · [Public repository](https://github.com/SumukhHebbar11/faultlab) · [Runnable v0.1.0 source release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0)
- [CI](../.github/workflows/ci.yml) · [Manual verification](../.github/workflows/verify-release.yml) · [Maintenance skill](../.agents/skills/faultlab-maintenance/SKILL.md)

## Scope, decisions and Codex record

CI exercises the existing gates on hosted Windows Server without relaxing tests or runtime controls. The release job is manually dispatched and validates source bytes against the approved commit before any install or test. Failure artifacts are deliberately limited to check outcomes rather than trying to redact arbitrary runtime logs.

- **Runtime telemetry, not human confirmation:** Codex CLI `0.170.0` recorded `gpt-6.2-sol / high / default` for implementation session `03d024806add689c`. The turn started at 2026-12-18T14:26:11.188Z, and its context was recorded at 14:26:14.264Z. The session inherited the configured model/effort rather than switching or delegating. That configuration suited cross-platform CI diagnosis and release verification without revisiting the product architecture; no separate human model selection was recorded for Stage 8. The [generated projection](submission/README.md) is the source for completed duration, token counters and the final timestamp; an open turn is not projected.
- **Capabilities and skills exercised:** PowerShell/.NET and Node, Git and Credential Manager, GitHub REST dispatch and completed-run/job/artifact inspection, Actionlint 1.7.12, locked npm, real sandboxed Playwright Chromium, and the Codex evidence collector. Used brainstorming and writing-plans for the authorized workflow design, test-driven-development for package controls, skill-creator for the skill structure, systematic-debugging for failed checks, commit, and verification-before-completion.
- **Skill invocation:** explicitly loaded and applied [`$faultlab-maintenance`](../.agents/skills/faultlab-maintenance/SKILL.md) from the repo root in this session. `python …/skill-creator/scripts/quick_validate.py .agents/skills/faultlab-maintenance` passed. The invocation exercised its boundary diff, regression suites, release verification, relative-link checking, and private collector/public-projection review; observed failures are below. This was explicit use of the local instructions, not a test of automatic picker discovery.

## Commands and local observations

- `actionlint -no-color`, `git diff --check`, and Markdown relative-target checks passed. The runtime, dependencies, Playwright configuration and existing tests are unchanged from the release. No application stores or raw Codex logs were included. Lint is not configured.
- `node --test scripts/collect-evidence.test.mjs scripts/verify-release.test.mjs`: 2 passed. The package controls reject bad SHA-256, wrong ZIP root, changed bytes with a matching checksum, and an existing destination. The first check of the public ZIP revealed its `faultlab-v0.1.0/` prefix; the corrected test and verifier require that exact root rather than discarding arbitrary path components.
- `./scripts/verify-release.ps1` independently matched all 194 files to `62130e043b629a77742dbaf4c903b4abcbc19a07` and SHA-256 `1b1374c1303a11da936b222632210156420ae4c3f7ded004f57f03d8e168c332`. On Windows 11 x64 build 26300, Node 24.18.0 / npm 11.5.2, ran `npm.cmd ci --no-fund --no-audit`, `npx.cmd --no-install playwright install chromium --only-shell`, `npm.cmd run typecheck`, `npm.cmd run build` and `npm.cmd run test:release -- --workers=1 --retries=0` from the clean public extraction. All passed, including **7/7 release cases (1.3 min)** using a fresh Headless Shell 160.0.8195.19 (1259).
- Local regression runs from the same verified source: `npm.cmd run test:unit` **41 passed**; `npm.cmd run test:integration` **32 passed**; `node --test --test-concurrency=1 dist/apps/local/src/runner/scenario.integration.js` **24 passed** (32.3 s); `npm.cmd run test:e2e -- --workers=1 --retries=0` **39 passed** (3.5 min). `npm.cmd run test:spike` was **18/19**: the `workerCrash` probe observed `active=0` but also `reaped=0`, failing the existing requirement that the guardian actually reap descendants in that probe. The count samples occupants after worker exit, so early browser termination could explain zero; this run does not prove which process exited when. It remains a failed control, not evidence of a leak or a pass. No retry was used to replace it. Historical green Stage 7 results remain in [Stage 7](07-ship.md).

## GitHub Actions

Workflow code was pushed in [`ff1bc05`](https://github.com/SumukhHebbar11/faultlab/commit/ff1bc05dc338fa93d97ac7924826380262d59b18), with hosted setup recovery in [`a838740`](https://github.com/SumukhHebbar11/faultlab/commit/a838740c6b6130e8649ce8e391f05c4ad291152c). Pushes used a normal fast-forward to `main`; the release workflow was dispatched with `POST /actions/workflows/verify-release.yml/dispatches` against `main`, and jobs and logs were read via GitHub REST.

| Workflow | Commit | Run | Outcome |
| --- | --- | --- | --- |
| Windows CI, push | `ff1bc05` | [50316720732](https://github.com/SumukhHebbar11/faultlab/actions/runs/50316720732) | Failed; job 14:34:29–14:35:53 UTC (84 s). Build, typecheck, 41 unit and audit passed. Integration 1/32, browser 7/19, compiled 1/24; full E2E and release web server failed storage startup. Collector passed; archive control failed in Windows PowerShell on `Get-FileHash`. |
| Verify published release, manual | `ff1bc05` | [50316762448](https://github.com/SumukhHebbar11/faultlab/actions/runs/50316762448) | Failed; job 14:34:43–14:35:43 UTC (60 s). Verified all 194 public ZIP files, locked install, pinned Chromium, typecheck and build; failed storage startup before release cases. |
| Windows CI, push | `a838740` | [50317507604](https://github.com/SumukhHebbar11/faultlab/actions/runs/50317507604) | Failed; job 14:38:45–14:46:11 UTC (446 s). Typecheck, build, 41 unit and both tooling controls passed; audit reported 0 vulnerabilities. Integration 4/32, browser 7/19, compiled 1/24, full E2E 16/39 (5.4 min), focused release 3/7 (30.4 s); failure artifact upload passed. |
| Verify published release, manual | `a838740` | [50317551500](https://github.com/SumukhHebbar11/faultlab/actions/runs/50317551500) | Failed; job 14:39:01–14:40:38 UTC (97 s). Integrity, locked setup, pinned browser, typecheck and build passed. All 7 release cases started after the scratch fix: 3 passed, 4 failed; the guarded runs could not establish the expected verdicts. |

The downloaded [first failure artifact](https://github.com/SumukhHebbar11/faultlab/actions/runs/50316720732/artifacts/17235243282) contained exactly one text file and 14 allowlisted status rows. No raw logs, private paths, stores or browser output were in the artifact. The recovery changes where the hosted runner creates disposable state and uses a .NET SHA-256 call from both PowerShell variants. The production storage ancestry checks remain unchanged.

The hosted image identifies as Windows Server 2025 Datacenter (OS build 26100, image `20261213.340.1`). The rerun measured `Default TEMP matches its native path: false` and integrity RID **12288**. After the scratch fix allowed the controller to start, this remained incompatible with the guardian's existing **8192** worker check before assignment and execution. The original browser probe recorded guardian error `-2146233079` (invalid operation) and refused subsequent work when cleanup could not be verified. The source release's guarded cases did pass on the normal medium-integrity Windows 11 release host. This is not a supported hosted-execution proof; the job continues to fail instead of suppressing or bypassing guarded tests.

## Remaining verification gaps

- A supported medium-integrity Windows setup is needed for a green automated browser gate. No self-hosted runner was enrolled and no GitHub-hosted security policy was changed.
- The fresh Windows 11 browser spike has an unresolved crash-cleanup observation. A historical green run or the passing compiled control does not override it.
- Independent Windows 11 machine setup, Narrator speech verification and the four-person usability pilot remain open from earlier stages. No user-target confinement or production coverage is claimed.
- The CI push and manual release dispatch were exercised. Pull-request and CI manual triggers were statically validated but not independently exercised; no extra pull request was opened.

## Finalization

Pre-close `node scripts/collect-evidence.mjs` recovered Stage 7's completed turn and preserved all 14 earlier sessions. Stage 8's completed turn belongs in a separate, post-turn regeneration. No tag, release asset, product code or competition form was modified.

### Post-turn regeneration

A separate local finalization step ran the collector after the implementation turn completed. The public projection adds the single reviewed Stage 8 turn and keeps all 15 earlier session records unchanged, including the Stage 7 recovery.

- Completed UTC: 2026-12-18T14:49:53.703Z; active duration: 1422731 ms.
- Logged token counters: input_tokens: 6489210; cached_input_tokens: 6326038; cache_write_input_tokens: 0; output_tokens: 46409; reasoning_output_tokens: 14548; total_tokens: 6535619. Cached and reasoning counts are breakdowns, not additional totals.
- True session lifetime and human confirmation of Stage 8 model settings are unavailable. No raw logs or store material was staged.
