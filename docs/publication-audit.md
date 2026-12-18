# Publication-readiness audit

**Scope:** proposed source/docs/evidence and locally reachable tracked history, including the preserved M6.5 branch. Publication, history rewriting and identity changes were not authorized.

This is the historical Stage 6 assessment. The subsequent [Stage 7 record](07-ship.md) and [execution evidence](../evidence/07-ship.md) document publication approval and the release-specific audit.

| Area | Finding and disposition |
| --- | --- |
| Secrets, personal information, paths and unrelated content | Scanned candidate and reachable text blobs for known credential shapes, private home paths, email shapes and sensitive-material terms. Reviewed candidate matches in context; privacy rules and synthetic controls are not reports of actual secrets or employer/customer data. This is a bounded audit, not a guarantee; see [execution notes](../evidence/06-document.md). |
| Git metadata | Reachable author/committer metadata includes non-no-reply identity information. Approve exposure or explicitly decide on a separate history treatment before publication. Nothing was silently changed. |
| Private sessions and generated data | Raw rollout logs, private extracts, local stores, browser caches/profiles, build binaries and test reports are not candidate artifacts. Keep the ignored data and disposable verification directories out of any submission. |
| Images | Visually reviewed the 25 tracked application PNGs in contact sheets, including the actual screenshots selected for the README. They show synthetic data, run/revision identifiers and timings, not a user's desktop or real application records. No embedded PNG text metadata was found. Review the final selected set before upload. |
| File sizes | No historical blob over 1 MiB in the inspected refs. Reviewed PNGs and structured fixture evidence are expected; neither Chromium binaries nor generated production bundles should be pushed. |
| Technical disclosure | Public security text summarizes the confinement decision and its consequence rather than publishing a new reproduction procedure or private host details. Retain the reviewed historical decision; reconsider publishing experimental refs separately from the intended production branch. |

## Licensing recommendation

Recommend **MIT for the project's original code and documentation**, only after the human confirms rights, the appropriate copyright notice, and authority to publish the relevant history and evidence. No project `LICENSE` is added and no rights-holder or copyright statement is invented.

The lockfile inventory covers **207 resolved non-link dependency records**, including versions for alternate platforms. Declared licenses: 157 MIT, 27 Apache-2.0, 14 MPL-2.0, six ISC, two BSD-3-Clause and one BlueOak-1.0.0. This counts package records, not unique license texts or shipped files. Review installed license files as authoritative rather than treating the lockfile as legal clearance. In particular:

- Preserve Playwright's license, NOTICE and third-party notices if redistributing it. Install Chromium via the pinned upstream command; the downloaded browser and support binaries are not part of a source release.
- Keep the applicable notices for Lucide icons (including any upstream terms in its license), React, shadcn-derived UI where applicable, and every third-party component actually redistributed. Check component provenance before public release. The favicon is repository SVG; the screens and sample data are bundled fixture artifacts. No separately vendored font or stock media was identified. Confirm rights before granting a license over them.
- Review MPL-2.0 and other component-specific obligations rather than assuming MIT relicenses dependencies. For a packaged release, inventory the actual payload, preserve required licenses and notices, and provide any required source/source-access information. A source checkout with the lockfile is not the same distribution as bundled production JS.

| Before publication | Human decision or next-stage action |
| --- | --- |
| Source, assets, evidence, and Git history | Confirm rights, author-identity visibility, which refs to publish, and explicit permission to publish. |
| MIT | Approve license and proper copyright line; verify final third-party notices for the actual distribution. |
| Security | Enable a private reporting route or designate a private maintainer channel. |
| Evidence | Regenerate after the final turn closes, review intended public excerpts and screenshots, and check applicable organizer requirements. |

These items are not public clearance. Ship and Automate remain pending.
