# FaultLab contributor instructions

FaultLab is a React/TypeScript, local-first frontend resilience tester. The initial release targets Windows 11. Read the [current plan](./docs/02-plan.md) and [challenge log](./docs/challenge-log.md) before changing scope. Work only on the lifecycle stage the human has requested; Stage 6 authorizes documentation, not implementation. For the implemented product, see the [architecture](./docs/architecture.md), [testing guide](./docs/testing.md) and [evidence index](./evidence/README.md). Record stage outcomes and human decisions in the log and stage evidence, not in this file.

## Conventions and boundaries

- Use strict TypeScript and schema-validated data. Keep React/browser-safe DTOs separate from Node, Playwright and disk I/O. The controller owns policy, persistence and admission; the worker owns browser execution and emits observations. Keep the demo independent of the controller and use an explicit contract between processes.
- Prefer existing code and small, readable changes. Add a dependency only for a concrete need. Use pinned, reproducible install and Chromium browser versions; do not introduce cloud or AI dependencies.
- Treat shipped scenario revisions as immutable. Replays refer to an exact revision, and changing a variant or build label does not change the revision. Preserve compatibility or report unsupported data clearly; do not silently coerce it.

## Safety and truthfulness

- Run only against the bundled fixtures in the supported product; developer-owned targets remain disabled after the M6.5 NO-GO. Keep the console loopback-only and user URLs disabled until confinement is verified. Do not bypass sandboxing, origin or destination policy, follow redirects, import browser credentials, automate authentication or test production targets.
- No arbitrary JavaScript, shell commands, user-provided executable paths or script injection as scenario actions. Do not add a generic forward proxy, remote runner, or scope-expanding switches that bypass policy.
- Use a fresh sandboxed Chromium run and bounded evidence. Do not persist network credentials, headers, bodies or raw query strings. Never commit real credentials, employer code, customer data or runtime evidence from user targets. Only reviewed synthetic fixture artifacts are candidates for publication.
- Never fabricate browser results, treat a configured fault as proof, or use retries to hide a flaky release gate. A missing fault cannot pass. Keep transport failures distinct from HTTP error responses, and retain invalid/partial run reasons rather than inventing outcomes.

## Verification and completion

- Add focused tests alongside changes. Run unit checks for contracts/matcher/verdicts, integration checks for runner/storage/API changes, and real Chromium E2E for browser-workflow changes. Test cleanup, denied destinations and missing faults with owned synthetic fixtures. Run the documented release gates on Windows 11; hosted CI cannot replace the release-host check.
- Before marking a milestone or stage complete, verify its acceptance criteria using fresh checks and record commands, versions, outcomes and remaining gaps. Keep planned work separate from measured results. Record Codex capabilities actually used and model, reasoning effort and mode only when human-confirmed.
- Do not publish a release or advance a lifecycle stage without the corresponding human instruction. Keep design detail in the plan and evidence in the evidence pack rather than duplicating either here.

## Codex evidence

- After every task and milestone, run `node scripts/collect-evidence.mjs` and record the relevant outcomes, commands, and commit links using the [collection guide](./evidence/collection.md). Regenerate after the last turn closes before submitting.
- Keep original logs and private extracts out of Git. Review public excerpts and results for credentials, personal information, private paths, and unrelated data. Label logged model/effort/mode as telemetry, separate from human confirmation; mark missing fields unavailable.
