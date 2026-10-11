# ADR-0015: Merge/unmerge as a reversible pairwise-rule store (`aggregation_rules`)

**Status:** Accepted
**Date:** 2026-07-07
**PR:** #607

## Context

Merging two contacts was destructive: `EntityMergeService.mergeEntities` /
`mergeWithFieldSelections` soft-deleted the loser entities, and reversibility
depended on `contact_snapshots` (a `restore-from-backup` model gated by a TTL
`expires_at` and `historyRetentionDays: 90`). Undo only worked while the
snapshot survived — it could not be reversed "forever" (NFR-AR4). Building on
the 52.1 raw source-record layer (ADR-0013), which keeps every source record
intact, unmerge should reduce to *stop grouping these records* rather than
*restore a backup*. This required a durable place to record the user's
"these two are the same" / "these two are NOT the same" decisions.

## Decision

Introduce `aggregation_rules`, a table of **pairwise rules** between two
entity ids, keyed by an order-normalized `UNIQUE(record_a, record_b)` pair
(`record_a < record_b` enforced in the repository so `(x,y)` and `(y,x)` are
one row). Two rule kinds — `keep_together` and `keep_separate` — with a
`source` (`manual_merge` | `dismiss` | `auto` | `migration`).

- **Pair identity = entity ids** (aggregate persons), not source-record ids —
  the rule is about "the two people the user acted on" and survives
  source-record churn.
- **`AggregationRuleRepository`** (constructed from a raw `db` handle, not
  `RepositoryManager`, which holds only entity/relation/vector — same seam as
  52.1), plus **`AggregateRecomputeService`** (transitive closure via a
  `UnionFind` extracted from `ClusteringService` into a shared module) and a
  thin **`AggregationRuleService`** API surface for downstream stories.
- **Precedence is asymmetric.** Recompute groups entity ids by the transitive
  closure of `keep_together` **only**; `keep_separate` never splits an existing
  cluster — it is a hard-negative consulted by the matcher (52.3) to block
  *automatic* joining. Explicit `keep_together` always wins for its pair.
- **Additive, non-fatal live taps.** Merge writes `keep_together` on both
  merge paths; `DuplicateReviewService.dismissGroup` writes pairwise
  `keep_separate` for every member pair of an N-member group. Both swallow
  errors — a rule-write failure can never break merge or dismiss.
- **Dual-path bridge.** The legacy snapshot-based undo is left untouched; new
  merges *additionally* write rules. Rule-store reversibility needs no
  `contact_snapshots` — deleting a rule + recompute is snapshot-free and
  time-unbounded.

## Consequences

- Unmerge becomes deleting a rule + recompute — reversible with no TTL, no
  90-day window, no snapshot dependence (NFR-AR4 satisfied at the
  rule/recompute level).
- 52.2 ships the reversible-rule **substrate**, not the display flip. The
  loser entity is still soft-deleted until **52.5** (per-field
  survivorship-at-read) makes the displayed aggregate a pure function of
  source records + rules. The rule is written from day one; 52.5 consumes it.
- The stored table is symmetric-looking but the two rule kinds are consumed by
  different subsystems (recompute vs matcher). Anyone extending recompute must
  not apply `keep_separate` exclusions there or the manual-merge-wins
  guarantee breaks.
- `UnionFind` is now a shared module; `ClusteringService` regression tests
  guard the extraction.

## Alternatives considered

- **Migrate historic `merge_history` rows to rules** (single-path). Rejected
  for this story: higher one-time risk and a data migration to validate; the
  dual-path bridge keeps legacy undo working with zero migration. A later
  corpus sweep (52.7) can backfill rules if desired.
- **Tapping `MergeOperationsService`** for the rule write. Rejected — it has no
  `db` handle; `EntityMergeService` (has `this.db`) and `DuplicateReviewService`
  (rule repo injected via an optional constructor param at the two composition
  roots) were the viable sites.
- **Applying `keep_separate` as a recompute exclusion.** Rejected — it would
  let a later dismiss override an explicit user merge.
