# Security and limitations

The Windows **controller runs bundled fixtures only**, including in the unpublished v0.2.0 candidate. Do not expose it remotely, use real credentials/data, or add external targets. FaultLab is not a general network interception tool or security scanner.

**Candidate only:** the [developer-side adapter](docs/developer-adapter.md#trust-and-limits) is a separate local Node process for trusted, disposable preview builds and synthetic handlers. Running a project script grants it your user privileges; neither the browser sandbox nor the guardian confines that script. No live server, URL admission or independent egress guarantee. Scenario JSON includes authored inputs and selectors. Imported result JSON is untrusted even if its hashes and verdict validate; do not treat it as attested CI evidence. The controller protections below do not apply to the caller’s project files.

## Protection boundaries

- **Local controller:** exact loopback listener and Host/peer validation, fetch-metadata checks at session bootstrap, Origin checks on mutations, and a random per-launch token for protected REST, SSE and artifact reads. No permissive CORS. Request and stream limits constrain ordinary resource use. This is not multi-user authentication.
- **Browser:** a fresh sandboxed Chromium run, narrowly scoped routing and explicitly bundled, fixed upstream traffic. The gateway does not follow redirects or forward credentials. A Windows Job Object supervises this process tree. These controls are defense in depth, not proof of complete browser network confinement.
- **M6.5 NO-GO:** the feasibility work found browser traffic could bypass the gateway; the alternative isolation attempt did not produce a working browser deployment. Developer-provided and arbitrary URLs remain disabled. The [decision record](evidence/03-build-m6.5.md) preserves the negative result; no supported workflow requires reproducing it.
- **Artifacts and redaction:** token-protected reads check run/evidence ownership and safe files. Observations exclude raw query values, credentials, headers and network bodies. Text is normalized and allowlisted; synthetic input, echo and result regions use fixture-specific screenshot masks. These are not general-purpose anonymization. Review every export and image before sharing.
- **Local data:** no application-level encryption. Immutable revisions retain authored synthetic values for replay; exports omit authored inputs, free-form labels and image bytes. Keep stores and backups private outside Git. A malicious process running as the same user, hostile host, or deliberate local store rewrite is outside the demonstrated protection boundary.

An abrupt controller termination can leave a temporary browser profile even when no live process survives. Recovery marks interruption; it does not claim cleanup or remove arbitrary temp directories. Optional diagnostics can expire or be cleared, but permanent in-app per-run deletion is not supported. See [Storage and recovery](docs/03-local-storage.md).

## Report a vulnerability privately

Use GitHub's [private vulnerability reporting form](https://github.com/SumukhHebbar11/faultlab/security/advisories/new) (**Security → Report a vulnerability**). Include the commit, OS, affected boundary and a minimal synthetic description, with credentials and private paths removed. If the form is unavailable, ask the maintainer for a private contact without disclosing details in the request. Do not put security details, raw logs, tokens, profiles or private screenshots in a public issue. No response SLA is implied.
