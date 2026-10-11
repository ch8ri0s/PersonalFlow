# ADR-0019: Historical corpus dedup runs as a resumable sweep service, not inside the backfill migration

**Status:** Accepted
**Date:** 2026-07-10
**PR:** #615

## Context

Epic 52 rebuilt deduplication (raw source records 52.1, aggregation-rule merge substrate 52.2, blocking keys 52.3, the unified Fellegi-Sunter matcher 52.4, read-time survivorship 52.5). The finale (Story 52.7) had to apply all of it *retroactively* to the pre-existing corpus: every contact predating the source-record layer needed provenance, and historical duplicates needed the new matcher run over them once.

Two forces shaped the design:

- **Umzug wraps each `up()` in a single BEGIN/COMMIT.** There is no per-batch commit inside a migration. Running the O(n×k) matcher over the whole corpus inside a migration would mean one unbounded transaction with no resume point — unacceptable for a data-safety-critical, once-against-the-real-corpus operation.
- **Provenance for old contacts is inference, not fact.** Many contacts have no reliable connector signal, so a real fraction land as `unknown` — and `unknown` must never be treated as a trustworthy source that could drive an auto-merge.

## Decision

Split the work into two independently-safe pieces:

- **Phase A — `20260711000000-backfill-source-records` migration.** A single idempotent, atomic, reversible bulk `INSERT…SELECT` into `contact_source_records`. Connector is *inferred* (apple_sync_state → apple; `properties.source`/`entities.source` mapped; LinkedIn diff observation → linkedin; **else `unknown`, never guessed**). Idempotency comes from a `NOT EXISTS(entity_id)` guard, **not** `ON CONFLICT` (which misfires on NULL `remote_id`). `down()` deletes only `provenance.method='backfill'` rows. A new `unknown` value is added to `SourceConnector` **and** `MergeSource`, ranked last in `DEFAULT_SOURCE_PRIORITY` — so it never outranks a real connector, and two `unknown`s compare same-source and thus can never auto-merge.
- **Phase B — `HistoricalDedupSweep` service** (`src/services/kg/workflows/deduplication/`), batched and keyset-paginated (never OFFSET). It first backfills `contact_blocking_keys` for pre-52.3 contacts, then runs the 52.4 `UnifiedDedupMatcher` over index-backed candidates. Per pair: `keep_separate` → skip; **`band==='auto' && !sameSource` (disjoint sources) → auto-merge** via `EntityMergeService` (writing a reversible 52.2 `keep_together` rule); everything else → `duplicate_groups` review queue. Resumability/idempotency come from `findPendingGroupByEntityIds` plus soft-delete skipping — no separate "completed" flag is needed for correctness. It is reachable via `DuplicateDetectionService.runHistoricalSweep()`, wired post-construction with `setHistoricalDedupSweep()`. `DuplicateScanService.runFullScan` was deliberately **not** reused (unbounded load, writes legacy `duplicate_suggestions`, never auto-merges).

## Consequences

- The corpus migration is safe to interrupt and re-run: the migration is a true no-op on re-run, and the sweep neither double-queues nor double-merges.
- Auto-merge on historical data is conservatively bounded to the disjoint-source safe band. Same-source duplicates (e.g. LinkedIn×LinkedIn extension dupes) and `unknown`-source contacts always route to review, never silent merge.
- The sweep has no scheduler or UI trigger yet — a reachable service method is the only entry point. Background scheduling, a `settings` completion flag, and richer Gmail provenance are explicit follow-ups.
- The `unknown` connector is now a permanent lowest-priority tier in the survivorship model that all future source-priority reasoning must account for.

## Alternatives considered

- **Do the whole thing in the migration.** Rejected: Umzug's single-transaction wrapping gives no resume point for O(n×k) matcher work over the real corpus.
- **Reuse `DuplicateScanService.runFullScan`.** Rejected: wrong output table, unbounded loading, no auto-merge path, no blocking-backed candidate generation.
- **Guess a connector for signal-less contacts.** Rejected as unsafe invention; `unknown` (ranked last, never auto-merges) is the honest default.
- **Persist a one-shot "sweep completed" flag.** Deferred: idempotent queueing/merging already makes re-runs safe; the only settings store is a heavyweight `BaseService`, out of proportion to the sweep's lean dependency list.
