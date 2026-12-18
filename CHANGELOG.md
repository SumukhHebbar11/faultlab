# Changelog

## 0.1.0 — 2026-12-18

- Bundled Windows 11 resilience lab: React console and catalogue, profile and analytics fixtures; structured scenarios; real Chromium HTTP error, abort, response delay and override; live monitoring; immutable replay and same-revision comparison.
- Added local scenario/run history, saved verified comparisons, authenticated evidence, sanitized JSON export, optional retention and interruption recovery.
- Review corrections validate observation consistency and screenshot checkpoints, prevent stale navigation, align the worker/browser cache and bind release checks to observed evidence. Reviewed product: `c0d25cf`. See [review findings](evidence/05-review-findings.md).
- Developer-owned targets are disabled after the [M6.5 NO-GO](evidence/03-build-m6.5.md). No permanent deletion of individual run manifests; abrupt-kill scratch profiles can remain.
- First public source release, with [Windows setup](docs/installation.md), an [MIT license](LICENSE), [third-party notices](THIRD-PARTY-NOTICES.md) and [release verification](docs/07-ship.md).
