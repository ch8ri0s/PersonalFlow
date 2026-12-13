# ADR-0064: Dedup same-source from live records; role mailboxes are not email evidence

**Status:** Accepted
**Date:** 2026-11-28
**PR:** #1121

## Context

Contact dedup scores pairs on several parallel paths (historical sweep, duplicate scan, creation-time check via `buildFsPair`, `UnifiedDedupMatcher.scoreNormalized`). Two evidence rules had diverged between them:

- Same-source detection used denormalized `properties.source` strings on some paths and live source records on others, so the sweep and the scan disagreed.
- Shared role addresses (info@, team@, support@, noreply@…) counted as email match/mismatch evidence, pushing unrelated people sharing a company mailbox into the auto-merge band.

## Decision

- Same-source is decided from live source records whenever both sides can be read, on every dedup path. A side with no live record is not same-source. `properties.source` strings are only a fallback when a side cannot be read (no id, no repo, or a failed read); a failed per-id read is caught and falls back instead of aborting a scan.
- A role address yields no email evidence (neither match nor mismatch). The role list is a single frozen shared module, `src/shared/matching/roleEmailAddresses.ts`, also used by `ContactClassifier` (whose classification is unchanged). A role main address falls back to the contact's first personal address so genuine mismatches still count. Blocking keys and candidate lookup are unchanged.
- Both rules apply identically on all scoring paths, guarded by a path-parity integration test.

## Consequences

- Sweep, scan and creation-time check now agree; corpus gate results are unchanged (autoMerged=1, queued=2).
- Creation-time check returns not same-source when the candidate has no live source record, even if labels match.
- Shared phone numbers and legacy email+phone exact clustering still count as identity (tracked as DW-368).
- New evidence rules must be added to every scoring path and covered by the parity test.

## Alternatives considered

- Keeping `properties.source` strings as the primary signal: rejected because denormalized strings drift from the live records.
- Treating role mailboxes as a mismatch signal: rejected; a shared mailbox says nothing about identity either way.
