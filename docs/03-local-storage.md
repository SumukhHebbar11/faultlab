# FaultLab local storage and recovery

Start the bundled-fixture console from the checkout:

```powershell
npm.cmd ci --no-fund
npx.cmd playwright install chromium
npm.cmd run build
npm.cmd start -- 4175
```

Open [http://127.0.0.1:4175](http://127.0.0.1:4175). One controller owns the data directory regardless of its HTTP port. Closing and reopening the same directory keeps its data. User-supplied test URLs remain disabled.

From the Dashboard, choose **Start guided demo**, inspect a broken implementation, then load its template. **Run scenario** saves the draft as an immutable revision and starts Chromium. In the result, inspect the fault and assertion evidence, replay on **Fixed**, then choose **Compare with source run**. Nothing is seeded into run history.

The build also produces the worker's local React bundles. Run the Windows checks from the checkout root:

```powershell
npm.cmd run typecheck
npm.cmd run test:unit
npm.cmd run test:integration
npm.cmd run test:spike
npm.cmd run test:e2e
```

`test:e2e` includes the M7 release specs. To run just those, use `npm.cmd run test:release`. Tests create isolated stores and do not use the console's default store.

## Data layout (version 1)

Windows default: `%LOCALAPPDATA%\FaultLab`. To use a separate local store, set `FAULTLAB_DATA_DIR` in the process environment before starting. Use a private local directory outside the source checkout, not a synced folder or network share. The console does not expose filesystem paths in API responses. Files inherit the local user's filesystem permissions; FaultLab does not encrypt the store.

| Directory | Content |
| --- | --- |
| `scenarios/` | Mutable scenario identity, ordered revision IDs/current head, archive flag, last change and generation. |
| `revisions/` | Immutable contracts, including explicitly authored synthetic inputs, with UUID, parent, timestamp and canonical SHA-256. The variant and build label are run inputs, not contract changes. |
| `runs/` | Checksummed, versioned JSON. Admission includes the request ID and an input fingerprint. Terminal replacement contains the manifest, exact revision/digest, effective settings, verdict, proof, assertion observations, bounded timeline and diagnostic state. |
| `artifacts/` | One optional PNG for an owned run. Its descriptor identifies the evidence ID and checkpoint; the controller verifies byte count and SHA-256 before download. |
| `comparisons/` | Saved directional run pairs for verified fixes and observed regressions. Opening a comparison re-evaluates stored proof. Saving it adds the history record without launching Chromium. |
| `settings/` | Versioned preferences and a generation for stale-write detection. Appearance remains browser-local. |

The controller holds an OS-released Windows pipe lease. It writes a uniquely named temporary file on the same volume, flushes it, then atomically replaces the committed JSON. Scenario edits append the immutable revision before advancing the pointer, and reject a stale head instead of overwriting it. A crash between those steps can leave an unreferenced revision: it does not become an executable head. An admitted run is committed before launching Chromium. A terminal record is published only after its critical JSON commit succeeds. Optional screenshot failure can leave an explicit failed-capture state without changing the assessment. Do not treat atomic replacement as a guarantee against device failure or power loss; process-restart behavior is the tested guarantee.

## Retention and archive

The oldest optional diagnostics expire at the first limit reached: 30 days, 50 runs, or 250 MiB by default. Settings can lower these limits or explicitly clear optional diagnostics for completed runs. The byte budget counts serialized network and console rows plus PNG bytes. Settings also shows total tracked storage, including retained manifests, scenarios and proof. Each run's collected evidence is bounded to 5 MiB, 200 network rows, 100 console rows and one 4 MiB PNG. Active runs are not eligible for cleanup.

The controller records which diagnostics were removed before unlinking the PNG. A subsequent maintenance pass can finish a known unlink interrupted by a crash; it never deletes files for unknown run IDs. Missing, failed, truncated and removed evidence are distinct from a failing assertion. Run manifests, verdicts, proof, assertions, revisions and saved comparisons outlive optional diagnostics. Archiving or restoring a scenario never clears its revisions or runs. There is no in-app permanent deletion of verdict history in M6. The store refuses new entries at 1,000 saved revisions, runs or saved comparisons; it does not silently evict history to make space.

## Recovery, backup and migration

- On restart, admission without a terminal commit becomes `EXECUTION_ERROR / INTERRUPTED`, with no verified cleanup or execution duration and no speculative proof. Reopening a run does not auto-replay it. Re-submitting its saved request ID returns the existing run.
- A failed critical write reports a storage error without exposing a pass. Restore free space and permissions, then restart to reconcile that admission. Completed, valid records are preserved. The Settings page reports invalid or unsupported records and write failures without exposing paths.
- The controller does not repair or overwrite unrecognized versions, malformed records or digest mismatches. Readable siblings and revisions remain available. An unreadable run record blocks new admissions until repaired because its request key cannot be checked reliably. Unsafe directories are rejected rather than followed. Uncommitted `.write-*.tmp` files are ignored, not promoted; the controller does not recursively clean application data.
- With the controller stopped, keep a private backup of the entire directory (all six subdirectories together). Restore a known-good copy to a new directory and point the controller at it. If none is available, start with a new directory and retain the old one for manual recovery. Do not edit the JSON or copy individual files between stores to force a revision or verdict. M1–M5 stored data only in memory, so there is no old on-disk format to migrate. Future versions require an explicit migration, never an on-read rewrite.

Only bundled-fixture traffic is executed. Stored observations omit raw query values, network payloads, credentials, cookies, headers, fill values, console arguments and stacks. Authored synthetic fill and override text must remain in scenario revisions so they can be replayed; never put secrets or real data in them, titles or build labels. Screenshots use the existing fixture masks. Authenticated reads validate IDs and run ownership, reject link traversal, and never return raw paths. Keep local data, backups, temp files and Codex transcripts out of Git.
