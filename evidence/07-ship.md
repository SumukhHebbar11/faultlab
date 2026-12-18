# Stage 7 — Ship evidence

## Authorization and Codex record

- **Human instruction:** Ship the original FaultLab project to the approved personal GitHub account as a public repository, preserve production history, use MIT with Sumukh Hebbar as copyright holder, approve existing Git identities and emails, and stop before Automate.
- **Human-confirmed configuration:** GPT-6.2 Sol, High reasoning effort, Agent mode. Sol High provides the appropriate reasoning depth for release engineering and publication verification without requiring Astra-level architectural analysis.
- **Separate observed telemetry:** local rollout `1e19b30187aae39c`, turn context recorded 2026-12-18T14:02:55.098Z, `gpt-6.2-sol / high / default`; Codex CLI `0.170.0`. The logged `default` mode is the runtime label, not a replacement for the human-confirmed Agent label. Completion time, duration, token totals and final tool counts are not available while the turn is open. The [collector](collection.md) intentionally omits the open turn. Regenerate and review after closure before organizer submission; no submission or automation was performed.
- **Capabilities:** PowerShell, local Git, Windows credential manager and GitHub REST, Node/npm, real sandboxed Playwright Chromium, an isolated local checkout/browser cache, Gitleaks, Python/Pillow history and PNG inspection, Markdown/checksum verification, and the local evidence collector. No subagents or independent human review were used. **Skills:** verification-before-completion, commit, playwright-e2e-testing and pages:write-page (used repository Markdown, not Space Pages).

## Release-host validation

Windows 11 Home Single Language 26H2 x64, build 26300.10253; Node.js 24.18.0 x64; npm 11.5.2; TypeScript 7.0.2; Playwright 1.66.0; Chromium Headless Shell 160.0.8195.19 (revision 1259). Ran the checks in a clean `git clone --no-local --single-branch --branch stage5/review` of `9dbdb89389db9d2dd1e8bfccadf9d188378cc460` with a newly provisioned browser cache and isolated data directories. The production/runtime and test tree is unchanged from that base.

| Command | Observed |
| --- | --- |
| `npm.cmd ci --no-fund` | Passed; 211 packages added, 222 audited. |
| `npx.cmd --no-install playwright install chromium --only-shell` | Passed in an empty browser cache; pinned Headless Shell and support utilities installed. |
| `npm.cmd run lint --if-present` | No lint script in the root or workspaces. No lint ran. |
| `npm.cmd run typecheck` and `npm.cmd run build` | Passed; strict checks, guardian, controller and both Vite apps. |
| Production controller on a separate loopback port | Compiled entry returned HTTP 200 and the FaultLab title. The default port was occupied; the documented alternate-port path was used rather than interfering with the existing listener. |
| `npm.cmd run test:unit` | 41 passed (27 contracts + 14 runner/evidence/storage). |
| `npm.cmd run test:integration` | 32 passed. |
| `npm.cmd run test:spike` | 19 passed; real Chromium, synthetic traffic, policy and cleanup checks. |
| `node --test --test-concurrency=1 dist/apps/local/src/runner/scenario.integration.js` | 24 passed on the production-compiled path. |
| `npm.cmd run test:e2e -- --workers=1 --retries=0` | 39 passed (3.6 min); one worker, zero retries. The repeat gate observed ten expected Broken failures and ten Fixed passes on the same immutable revision; missing-fault controls did not pass. |
| `npm.cmd run test:release -- --workers=1 --retries=0` | 7 passed independently (1.3 min); one worker, zero retries. Overlaps the full E2E suite. |
| `node --test scripts/collect-evidence.test.mjs` | 1 passed. |
| `npm.cmd audit` | Fresh full dependency audit exited 0; 0 reported vulnerabilities at check time. |

## Publication audit and evidence

Reviewed the [Stage 6 audit](../docs/publication-audit.md). The human resolved the license, rights and Git identity holds. Source-only packaging excludes installed dependencies and browser downloads; the notices credit shadcn/ui and include the notices for Lucide and its Feather-derived icons. Dependency license obligations remain with upstream packages. The product and its synthetic fixtures are unchanged.

- `gitleaks git --log-opts=HEAD --redact=100` with checksum-verified Gitleaks 8.30.1 scanned the 36-commit release ancestry. The single generic-key match at `839ed0d` is the catalogue's synthetic scenario template ID, not a credential. Retained without adding an allowlist or changing history.
- A Git object inventory and local text/signature review audited all 377 unique ancestral blobs at the base. No tracked logs, private extracts, generated binaries, other binary formats, home paths, transcript records or blobs above 1 MiB were found. The only email-shaped text in blobs was an intentionally fake collector test value; Git metadata is separate and its publication was explicitly approved. Reviewed sensitive-term hits were guidance, source/test identifiers or synthetic controls. These checks are bounded and do not prove the absence of every possible secret.
- Visually inspected 25 synthetic evidence PNGs as contact sheets and verified PNG integrity. No embedded text metadata or identifiable personal data was found. The README's Playground and Comparison are real fixture screenshots with different historical candidates; neither is a fresh Stage 7 runtime artifact.
- `node scripts/collect-evidence.mjs` regenerated the public pack from 14 completed sessions, recovering Stage 6 and preserving earlier turns. `git merge-base --is-ancestor` verified all 30 distinct public evidence commit IDs on the production ancestry. The first check passed a historical annotation to Git as part of a hash; extracting the actual commit ID corrected the verifier. Historical M6.5 experimental IDs are retained as prose provenance in the stage record and not required for public evidence or tests.
- Checked 408 relative Markdown links, including README screenshots and the installation and evidence paths, across 39 documents. No missing targets or anchors.

GitHub account authentication was verified via `GET /user` using the installed Git Credential Manager's existing credential. GitHub CLI was not available. The verified account was `SumukhHebbar11` (personal); no credentials were written to release files or tool output. The earlier process-start PowerShell command was blocked by execution policy; the owned Node child-process smoke check succeeded without modifying local policy or unrelated processes.
