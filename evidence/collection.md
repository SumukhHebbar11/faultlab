# FaultLab evidence collection

From the repository root, with Node 24 and the local Codex logs:

```powershell
node scripts/collect-evidence.mjs
```

This regenerates the submission pack's [manifest](./submission/manifest.json) and [session summary](./submission/README.md). Include the linked [research](./01-understand.md), [planning](./02-plan.md), [M1](./03-build-m1.md), [M2](./03-build-m2.md), [M3](./03-build-m3.md), [M4](./03-build-m4.md), [M5](./03-build-m5.md), [M6](./03-build-m6.md), [M6.5](./03-build-m6.5.md), [M7](./03-build-m7.md), [Stage 4](./04-test.md), [Stage 5](./05-review.md), [Stage 6](./06-document.md) and [Stage 7](./07-ship.md) evidence when submitting. The output is not sent anywhere.

The [submission scope](./submission-scope.json) freezes the published snapshot. The collector also generates a [per-turn table](./submission/turns.md) and [conversation appendix](./submission/conversation.md) from the structured telemetry and reviewed excerpts. The [completeness record](./submission/completeness.md) explains the boundary and omissions.

## After each task and milestone

1. Record project decisions, verification commands, measured results, and commit associations in the stage evidence. Add a reviewed entry in [reviewed-turns.json](./reviewed-turns.json) under the session key, using the one-based turn ordinal as its array position (zero-based index in JSON; use null for gaps). Include only safe transcript excerpts, command examples, known skills, outcomes and verified Git hashes. Distinguish explicit telemetry, documented evidence and unavailable fields.
2. Run the collector. Private snapshots continue to update; the public snapshot includes only completed turns at or before the configured cutoff. Review only in-scope turns in the public review file. To create a later submission snapshot, explicitly revise the cutoff and review the newly admitted turns after closure; ordinary regeneration does not move the cutoff.
3. Check the generated diff and review the stage records for private details before sharing. The public allowlist never copies log text or tool arguments; the review file is deliberately public input and must not contain secrets, private paths or unrelated data.

## Scope, storage, and limitations

- Reads only rollout JSONL files in Codex's local sessions / archived_sessions directories (under CODEX_HOME, or the user's default .codex directory). No global history, account database or auth files are read. Requires an exact normalized repository root in the rollout metadata and each logged turn context. Rolls with other workspaces are excluded; a mention of FaultLab is not enough. Run in the original checkout when recovering its records.
- One private snapshot per hashed source session ID under the Git-ignored `.codex-evidence-private/` directory. The collector updates changed snapshots, collapses identical or prefix copies, and does not duplicate prior turns on rerun. Leave original logs in Codex storage. Private files contain sensitive text and should not be uploaded or added with forced staging. On Windows the directory inherits local ACLs; Git ignore is not access control.
- The private snapshot retains logged user/assistant text, delegated messages, and tool inputs/outputs; commands may be embedded in wrapper inputs. No hidden reasoning, system instructions, attachment bytes or account records are collected. Public tool timestamps and counts are for logged calls, not an estimate of individually executed shell commands. Reviewed public excerpts and commands are intentionally selective. Test results, capabilities, skills and commit linkage are reviewed, not guessed from free text.
- Time is UTC. Elapsed and active durations differ: a span includes idle gaps, while active is the sum of completed task durations. A true session end is unavailable. Counters describe logged token usage, including cached input; they are not billing totals. Do not add cached or reasoning counters to the reported total. Delegation is a separate session; do not blindly sum elapsed spans.
- Only locally retained records can be recovered. No inferred end times, model settings, counts or unpublished tool output. A missing reviewed historical log makes regeneration fail rather than silently replacing the existing pack with an incomplete one.

Collector regression check: `node --test scripts/collect-evidence.test.mjs`. Include [Stage 8 automation evidence](08-automate.md) alongside the generated files; its hosted run links are reviewed records, not generated telemetry.
