# Stage 6 — documentation evidence

18 December 2026 · [Stage decision](../docs/06-document.md) · [Judge index](README.md) · [Publication audit](../docs/publication-audit.md).

## Human objective and Codex contribution

Reviewed prompt excerpt: “Stage 5 — Review has received human approval. Proceed exclusively with Stage 6.” The human requested an accurate public documentation set, measured setup on the existing Windows host, historical evidence recovery, and local commits without shipping. Codex traced the plan, review, source, tests, fixtures, storage/API/routes and existing evidence, wrote the Markdown and diagrams, checked setup and claims, and audited the publication candidate.

Capabilities used: local PowerShell and Git, clean detached worktree, npm/Node, Playwright production Chromium, image inspection (Pillow contact sheets and local viewer), Mermaid parser in a disposable directory, Markdown/link/commit checks, local evidence collector. Skills used: pages:write-page (repository format honored; no Space created), verification-before-completion, commit. No subagent or remote publication was used in Stage 6. No app, test, lockfile, or collector behavior changed.

Stage 6 runtime telemetry: source `62f3d5335b7593e9`, started 2026-12-18T13:36:41.417Z, gpt-6.2-sol / medium / default. Model selection rationale and human-confirmed model/effort/mode: unavailable. This turn's end, completed active duration and token counters are unavailable until closure. The public session pack only uses completed turns; do not backfill or infer telemetry. Reviewed response summary: Stage 6 documents the bundled-only workflow and its negative results; the existing Windows host passed install/build and the focused Chromium gate; public release remains gated on human approval and publication checks.

## Chain of custody and retrospective collection

`git worktree list`, `git branch -avv`, `git merge-base --is-ancestor` and a scoped `git diff --exit-code` verified the Stage 4 tip `15e3c85`, Stage 5 production `c0d25cf`, and evidence commits `4b83e1d` and `fac328f` already in the primary checkout. The Stage 4 fix `16d167c` is also in that ancestry. At intake, app/contracts/tests/scripts and package/config files were unchanged from `c0d25cf` to `fac328f`. No merge, cherry-pick, or rewrite was needed. The stale `master` branch is the original planning baseline, not the reviewed candidate.

`node scripts/collect-evidence.mjs` recovered **13 sessions with completed turns** including the Stage 5 continuation. Stage 5 primary `c8a21d9ede26b06d` now has two turns: 873,823 ms / 7,125,181 logged total tokens and 1,368,520 ms / 10,111,516 tokens. Recovered Stage 5 delegated check `fd43945748a32c97` remains separate. Runtime telemetry is gpt-6.3-astra / xhigh / default, not human confirmation. The [pack](submission/README.md) links commands, selected excerpts and commits; none of the token totals represents unique content or billable usage. `node --test scripts/collect-evidence.test.mjs` passed 1/1. Regenerate after the final turn closes, before submitting.

## Fresh Windows verification

Existing Windows 11 x64 host, OS build 26300, Node 24.18.0 x64, npm 11.5.2. Used a clean detached worktree at `fac328f`, newly installed dependency tree, new absolute Playwright cache and disposable stores. Not independent-machine verification.

| Check | Observed outcome |
| --- | --- |
| `npm.cmd ci --no-fund` | Exit 0; 211 packages added. npm reported zero advisories at installation; not a security or licensing guarantee. |
| `npx.cmd --no-install playwright install chromium --only-shell` | Exit 0; downloaded Headless Shell 160.0.8195.19/rev 1259 and support tools into the isolated cache. |
| `npm.cmd run build` | Exit 0; controller/guardian and both Vite apps compiled. |
| `npm.cmd start -- 43821` | HTTP 200 console HTML at loopback using an isolated store. The default 4175 and first alternate 4176 were occupied; existing listeners were not stopped. |
| `npm.cmd run dev` | HTTP 200 UI HTML on 5173; dev is UI-only. |
| `npm.cmd run preview -w @faultlab/web -- --port 43822` | HTTP 200 static HTML; direct workspace invocation correctly passes the port flag. |
| `npm.cmd run test:release` | **7/7** in 1.3 min, one worker and zero retries, after build. Included guided keyboard/restart workflow, six healthy variants, focused retry, fixture server controls, all faults, missing-fault control, and ten Broken failures / ten Fixed passes in a single test. These cases overlap the Stage 5 full suite. |

An initial release invocation was mistakenly started before the build finished and failed to load the compiled controller (no tests ran). A root preview command with an appended port failed because nested npm did not forward the option; the documented workspace command corrected it. Neither was a flaky-test retry. Stage 5's final measurements and failures remain in [the original record](05-review.md).

## Documentation, privacy and verification

Cross-checked fault modes, routes, storage bounds, verdict priority, launch scripts and versions against the code. Parsed both architecture flowcharts with Mermaid in a disposable directory. Verified 385 relative references across 37 Markdown files with zero failures, including image targets and anchors; root npm scripts and 10 historical commit references resolved. Checked Git whitespace and application-tree equivalence. Replaced four broken experimental-branch links with references to the preserved experiment commit; no historical observations were changed. Visually inspected 25 tracked PNGs as contact sheets and checked their metadata. Scanned reachable Git blobs for common credential shapes, absolute user paths, email shapes and sensitive-material terms; email candidates were package/synthetic test syntax, and privacy policy hits were expected. Largest inspected historical blob: 168,879 bytes (synthetic comparison PNG). No raw transcript, browser binary or real run store was identified in tracked history. Author/committer identity exposure still needs human approval; no identities were changed.

Latest full-suite counts and measured timing are cited as Stage 5, not silently reused as Stage 6 results. Narrator speech, the human usability pilot and an independent machine remain unverified. No release was published, and no automation was created.

The public documentation, guides and audit were committed locally as `623cadb`. The follow-up evidence commit records the recovered Stage 5 continuation and the Stage 6 decision without changing historical measurements.
