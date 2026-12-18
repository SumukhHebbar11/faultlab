# Contributing to FaultLab

Read [AGENTS.md](AGENTS.md), [Architecture](docs/architecture.md) and the [challenge log](docs/challenge-log.md). Work only within the lifecycle step the maintainer has authorized. This is a publication candidate, not a grant of rights to redistribute it.

Use the [Windows setup](docs/installation.md), keep changes small, and preserve scenario revision compatibility. Include clear expected/observed behavior and a synthetic fixture or focused regression for behavior changes. Run the [relevant checks](docs/testing.md), including a built Chromium workflow on Windows 11 for browser changes. Preserve failed runs in the evidence record rather than retrying until green.

Keep developer URLs, authentication automation and arbitrary scenario code out of scope. Do not commit local stores, generated binaries, private evidence, credentials, employer/customer material or data from third parties. For vulnerabilities, follow [private reporting](SECURITY.md#report-a-vulnerability-privately).

Describe test versions and actual results when proposing a change. For Codex-assisted milestones use the [collection guide](evidence/collection.md). Only reviewed synthetic evidence should be considered for publication.
