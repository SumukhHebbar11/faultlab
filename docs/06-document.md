# Stage 6 — Document

The human approved Stage 5 and authorized documentation only. The primary checkout contains Stage 4 at `15e3c85` and the reviewed production candidate `c0d25cf`, followed by evidence commits `4b83e1d` and `fac328f`. No runtime, tests, lockfile or source behavior changed here.

| Audience | Start here |
| --- | --- |
| First-time reader | [Public README](../README.md) and [Windows setup](installation.md) |
| Lab user | [Guided workflow and verdicts](user-guide.md) and [storage/recovery](03-local-storage.md) |
| Maintainer | [Architecture](architecture.md), [Testing](testing.md), [Contributing](../CONTRIBUTING.md) and [Changelog](../CHANGELOG.md) |
| Security or publication reviewer | [Security and limitations](../SECURITY.md), [Publication audit and license recommendation](publication-audit.md) |
| Competition reviewer | [Evidence index](../evidence/README.md), [Stage 6 execution](../evidence/06-document.md) and [sanitized sessions](../evidence/submission/README.md) |

The public path is **install → run one confirmed fault on Broken → replay the exact revision on Fixed → inspect and compare**. Current measured evidence is linked from the reviewed candidate; earlier results and rejected approaches remain historical, not superseded in place. Neither fault injection, assertions, screenshots nor a same-revision fix establish general application resilience. M6.5 remains **NO-GO for developer-owned targets**.

**Recommendation: CONDITIONAL GO for Stage 7 — Ship planning, not public release.** Before publication, obtain explicit authorization for the repository/history (including existing author identities), determine rights and approve the license and notices, and configure private vulnerability reporting. Regenerate and review the sanitized pack after the final turn closes. Independent-machine setup, Narrator speech and the human pilot have not been verified; disclose or close those gaps rather than converting them to passes. Ship and Automate remain pending. Nothing was pushed, tagged, published or scheduled.
