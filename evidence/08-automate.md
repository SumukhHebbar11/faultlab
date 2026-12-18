# Stage 8 — Automate evidence

The human authorized Windows CI, read-only release verification, a repository-local Codex skill, a commit and push to the approved public repository, execution on GitHub Actions, and finalization of the sanitized evidence. The published v0.1.0 tag and assets must not change. No product expansion, weaker containment or submission form is authorized.

- [Automation and repeat commands](../docs/08-automate.md) · [All stages](README.md) · [Public repository](https://github.com/SumukhHebbar11/faultlab) · [Runnable v0.1.0 source release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0)
- [CI](../.github/workflows/ci.yml) · [Manual verification](../.github/workflows/verify-release.yml) · [Maintenance skill](../.agents/skills/faultlab-maintenance/SKILL.md)

## Decisions and execution

CI exercises the existing gates on hosted Windows Server without relaxing tests or runtime controls. The release job is manually dispatched and validates source bytes against the approved commit before any install or test. Failure artifacts are deliberately limited to check outcomes rather than trying to redact arbitrary runtime logs.

Execution and the post-turn telemetry projection will be recorded separately after results are available. Historical release-host results remain in [Stage 7](07-ship.md).
