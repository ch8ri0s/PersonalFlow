# ADR-0044: User dispositions are immutable observations, inherited read-through across merges

**Status:** Accepted
**Date:** 2026-10-16
**PR:** #967

## Context

Story 49.4 (FR-GA6) lets the user dismiss, snooze (1–365 days) or undo a profile gap without inventing data. Three questions shaped the design:

1. **Where the state lives.** A new table needs a migration, and dispositions need history so that undo works and "latest wins" can be decided.
2. **When a dismissal ends.** A dismissal must lapse once the gap stops being continuously present. `entities.updated_at` cannot be the signal, because embedding, dedupe-key and every relation write bump it.
3. **What happens on merge.** The survivor should keep the loser's dispositions, and undoing the merge should restore them. The live merge (`MergeOperationsService`) re-creates relations through plain `createRelation` with no marker, and the story's frozen intent forbids writes in the merge path.

## Decision

- **Storage:** dispositions are immutable `gap_disposition` observations, keyed by entity and `gap_type`. There is no migration. Undo (`clear`) appends a reversing observation, and `reverts_id` is computed server-side. Latest wins by observed time, then `rowid`. At an equal time, a contact's own disposition beats an inherited one.
- **One suppression rule:** `applyGapSuppression` is shared by `GapAnalysisService` (per contact; `include_dismissed` annotates instead of hiding) and `computeGapRollup` (bulk, extending `GapRollupRepository` with three queries). This keeps the panel, the MCP surface and the rollup's `open` count in agreement, following ADR-0042.
- **Continuity (option D):** a dismissal ends only on per-type evidence. For `stale_interaction`, that is an interaction at or after the dismissal minus 90 days. For relation-backed gaps, it is a write to the matching relation type, including ended and soft-deleted rows. For `orphan`, it is any relation write. `entities.updated_at` is never used. A snooze is time-only.
- **Merges are read-through:** the reader also reads the dispositions of every contact merged into the survivor via `merge_history`, following chains transitively and skipping undone merges. Nothing is written on merge. Relation writes on the survivor within 60 s of a non-undone merge are not counted as evidence, which stands in for the missing merge marker.
- **Isolation from other observation consumers:** `gap_disposition` is excluded from the `has_observations` filter and from delete-impact counts.
- **IPC:** `kg:intelligence:gapDisposition`, with a strict schema, broadcasts `kg:change` for the contact.

## Consequences

- No schema change, and undo of a merge restores the loser's dispositions for free.
- Any new observation type used as internal state must be excluded from user-facing observation filters and counts, as `gap_disposition` is.
- Accepted miss: properties have no history, so a value typed and then cleared keeps the dismissal.
- The 60 s merge window is a heuristic. A genuine relation edit on the survivor inside that window is also ignored. A merge-path marker would replace it, but that requires touching the merge path.
- Read cost grows: the 10k-contact rollup takes about 440 ms with seeded dispositions and merge chains, up from about 40 ms (budget 2 s). If the `observations` scan becomes the bottleneck, an `(entity_id, observation_type)` index needs a migration.
- Deferred: a disposition write might nest inside an in-flight async merge transaction. This is unverified and tracked in `deferred-work.md`.

## Alternatives considered

- **Continuity by `entities.updated_at` (option A):** background writers would end dismissals spuriously.
- **Write-time hooks in every writer (option B, continuity):** exact, but it touches every write path, including MCP `updateContact`.
- **Per-field history (option C):** it does not exist before Epic 40.
- **Copying dispositions on merge:** undoing a merge would have to append compensating `clear` entries, and it adds a write to the merge path.
- **Dropping inheritance:** merged contacts would resurface gaps the user had already dismissed.
- **Excluding `merged_from_%` relation sources:** this matches nothing on the live merge path, because only the unused bulk copier stamps it. It stays as a secondary filter.
