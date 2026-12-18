# Stage 7 — Ship

FaultLab v0.1.0 is a Windows 11 x64 source release for the bundled React fixtures only. The human approved publication to the personal GitHub account, MIT licensing with Sumukh Hebbar as copyright holder, and public visibility of existing Git author identities and email addresses. No application behavior, test logic, pinned dependency, or existing commit was changed for Ship.

- [GitHub project](https://github.com/SumukhHebbar11/faultlab) · [v0.1.0 release](https://github.com/SumukhHebbar11/faultlab/releases/tag/v0.1.0)
- [Installation and checksum verification](installation.md) · [Execution evidence](../evidence/07-ship.md) · [Evidence index](../evidence/README.md)
- [MIT license](../LICENSE) · [Third-party notices](../THIRD-PARTY-NOTICES.md) · [Private security reporting](../SECURITY.md#report-a-vulnerability-privately)

## Scope and disposition

**CONDITIONAL GO for the bundled-fixture release only.** Clean installation, type and build checks, unit and integration suites, browser controls, full E2E and focused release gates all passed on the existing Windows 11 release host. See the [verification record](../evidence/07-ship.md) for commands, measured counts and checks intentionally not claimed.

The release archive is runnable after the documented locked install, pinned Chromium Headless Shell provisioning, and local build. It is not a precompiled installer or hosted service. Publish only the production lineage as `main` and the `v0.1.0` tag; retain the M6.5 experiment locally. Its [NO-GO decision and observations](../evidence/03-build-m6.5.md) are preserved in-tree without a dependency on its experimental code or refs.

Independent browser egress confinement is unproven. Developer-provided and arbitrary targets stay disabled, and no live deployment is provided. There is no standalone lint script. Independent-machine setup, Narrator speech verification and the four-person human usability pilot did not occur. The app does not permanently delete individual runs; abrupt controller termination can leave a scratch browser profile.

Stage 8 — Automate is not authorized and was not started.
