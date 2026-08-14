# Aggregation-Exceptions Rule Store — Solution Design (Story 52.2)

**Status:** Proposed (Task 1 gate — pending human review)
**Date:** 2026-07-07
**Story:** 52.2 — Aggregation-Exceptions Link Store: Merge as a Reversible Rule (foundation)
**Builds on:** [`2026-07-07-source-record-layer-design.md`](./2026-07-07-source-record-layer-design.md) (52.1)

---

## 1. Problem & scope

Today merging is destructive: `EntityMergeService.mergeEntities` / `mergeWithFieldSelections` soft-delete the loser entities and reversibility depends on `contact_snapshots` (TTL `expires_at`) + `merge_history`. 52.2 makes "these two are the same" (`keep_together`) and "these two are NOT the same" (`keep_separate`) **stored pairwise rules**, so unmerge is deleting a rule — reversible forever.

### Cross-story scope boundary (important)

A *fully* non-destructive merge (AC2 "nothing soft-deleted") only becomes visibly correct once **52.5** (per-field survivorship-at-read) makes the displayed aggregate a pure function of source records + rules. Until then the displayed merge still uses the existing (destructive) path. So **52.2 ships the reversible-rule _substrate_**, not the flip of merge to non-destructive display:

- ✅ 52.2: rule store, recompute/grouping service, service APIs, **additive non-fatal rule-writes** at merge + dismiss, dual-path bridge.
- ⏭ 52.5: turns the aggregate's displayed values into rule-driven survivorship; only then is the loser no longer soft-deleted.

This staging keeps 52.2 additive and avoids destabilizing the "genuinely well built" (architecture review) merge/undo machinery. The reversible rule is written from day one; 52.5 consumes it for display.

## 2. Decisions

### D1 — Pair identity: **entity ids** (aggregate persons)
`record_a` / `record_b` are `entities.id`. Rationale: the rule is about "the two people the user merged," survives source-record churn, and matches the epic text ("pairwise rule over the two contacts"). Consistent with 52.1 (source records hang off `entity_id`).

### D2 — Bridge: **dual-path** (leave legacy undo untouched)
Grounding confirms legacy undo (`MergeHistoryService.canUndoMerge` → `EntityMergeService.undoMerge`, restore-from-snapshot) is self-contained; an additive `aggregation_rules` insert cannot interfere. So: **new merges additionally write a `keep_together` rule; legacy `merge_history`/snapshot undo keeps working unchanged.** No data migration of historic `merge_history` rows in this story (lower one-time risk; the corpus sweep 52.7 can backfill rules if desired). AC6 is proven by the existing merge/undo suite staying green.

### D3 — `keep_separate` on dismiss: **all pairwise combinations of group members**
`DuplicateReviewService.dismissGroup` acts on an N-member `duplicate_group`. We fetch members (`duplicateGroupRepo.getMembers`) and write a `keep_separate` rule for **every unordered pair** of member entity ids, so no two dismissed members re-surface against each other (52.3's matcher consults `isKeepSeparate`). Groups are small; pairwise is bounded and unambiguous.

### D4 — Precedence: explicit `keep_together` always wins for its pair; `keep_separate` blocks only automatic joining
Recompute groups entity ids by the **transitive closure of `keep_together`** rules (via UnionFind). `keep_separate` does **not** split a `keep_together` cluster — it is a hard-negative consulted by the matcher (52.3) to prevent *auto*-joining, surfaced here as `isKeepSeparate(a,b)`. So in pure recompute, `keep_separate` has no effect on grouping (documented + tested). This mirrors the matcher rule "never auto-join two records from the same source → review only."

### D5 — Recompute is a pure, deterministic grouping (not value-selection)
`recomputeAggregate(entityId)` → `{ entityIds: string[]; sourceRecords: ContactSourceRecord[] }`: the cluster of entity ids joined to `entityId` by `keep_together` closure, plus their gathered 52.1 source records. It decides **which records are one person**, never **which field values win** (that is 52.5). Pure function of (rules + source records) — running twice yields the same result.

### D6 — UnionFind reuse via extraction
The live `UnionFind` (path compression + union by rank) is a **private** class inside `ClusteringService.ts` (the story's `deduplication/clustering/UnionFind.ts` was deleted as dead code). We **extract it verbatim** to `src/services/kg/workflows/deduplication/clustering/UnionFind.ts`, export it, and re-import it in `ClusteringService.ts` (no behavior change — `ClusteringService` tests must stay green). `AggregateRecomputeService` reuses the same class. API: `find`, `union`, `getRoots`, `getSet` (no size cap — matches the live version).

## 3. Schema — migration `20260708000000-add-aggregation-rules.ts`

```sql
CREATE TABLE IF NOT EXISTS aggregation_rules (
  id         TEXT PRIMARY KEY,
  record_a   TEXT NOT NULL,   -- canonical order: record_a < record_b
  record_b   TEXT NOT NULL,
  rule       TEXT NOT NULL CHECK (rule IN ('keep_together','keep_separate')),
  source     TEXT NOT NULL CHECK (source IN ('manual_merge','dismiss','auto','migration')),
  created_at INTEGER NOT NULL,
  created_by TEXT,
  UNIQUE (record_a, record_b)
);
CREATE INDEX IF NOT EXISTS idx_aggregation_rules_record_a ON aggregation_rules(record_a);
CREATE INDEX IF NOT EXISTS idx_aggregation_rules_record_b ON aggregation_rules(record_b);
```
- Canonical ordering (`record_a < record_b`) normalized in the repository so `(x,y)` and `(y,x)` are one row; UNIQUE backs `ON CONFLICT` toggle/upsert (MEMORY: UNIQUE required for `ON CONFLICT`).
- Raw `Database.Database`, no self-transaction (Umzug wraps). `down()` drops the table.

## 4. Repository + services

- **`AggregationRuleRepository`** (`IDatabaseAccess`, mirrors `FieldProvenanceRepository`/`ContactSourceRecordRepository`): `upsert({recordA, recordB, rule, source, createdBy})`, `delete(a,b)`, `getByRecord(id)`, `getRule(a,b)`, `isKeepSeparate(a,b)`, `getAllKeepTogether()` (for recompute closure). Normalizes pair order at the boundary. No try/catch (transaction-participating).
- **`AggregateRecomputeService`**: `recomputeAggregate(entityId)` — builds UnionFind from `getAllKeepTogether()`, returns the cluster + gathered source records (`ContactSourceRecordRepository.getByEntity`, synchronous).
- **`AggregationRuleService`** (thin API surface for 52.3/52.6, AC8): `writeRule(a,b,rule,meta)`, `deleteRule(a,b)`, `getRulesFor(id)`, `isKeepSeparate(a,b)`, `recomputeAggregate(id)`. Pair-order normalized inside so callers pass ids in any order.

## 5. Live taps (additive, non-fatal — cannot break merge/dismiss)

- **Merge** (`EntityMergeService.mergeEntities` + `mergeWithFieldSelections`): after the transaction resolves successfully, a shared private `recordKeepTogetherRules(survivorId, loserIds, userId)` writes `keep_together(survivor, loser)` per loser (`source:'manual_merge'`), constructing `AggregationRuleRepository` from `this.db` (BaseService), wrapped in try/catch→`logger.warn`. Never rolls back or fails the merge.
- **Dismiss** (`DuplicateReviewService.dismissGroup`): after the status update, fetch members and write `keep_separate` for all member pairs (`source:'dismiss'`), non-fatal. `DuplicateReviewService` gains an **optional** `aggregationRuleRepo?` constructor param (wired in both composition roots; existing test constructors omit it → dismiss tap no-ops, prod wires it).

## 6. Wiring (two parity composition roots — 52.1 precedent)

Construct `AggregationRuleRepository(db)` + `AggregateRecomputeService(...)` in **both** `CoreServiceRegistry.ts` (`initSharedWorkflows`) and `workflow-services.ts` (`initializeWorkflowServices`), and pass the rule repo into `DuplicateReviewService`. `EntityMergeService` needs no wiring change (constructs from `this.db` inline). Not registered in `RepositoryManager` (holds only entity/relation/vector).

## 7. Tests (AC2–AC7)

1. Repo unit: upsert/toggle idempotency; pair-order normalization (`(x,y)`==`(y,x)`); `isKeepSeparate`; delete.
2. Recompute: `keep_together` joins; transitive closure across 3+ ids; determinism (twice = same); precedence — `keep_separate(b,c)` does not split `keep_together(a,b)`.
3. Unmerge-forever (AC4/NFR-AR4): write `keep_together` → recompute groups → `deleteRule` → recompute splits; no dependence on any TTL/snapshot/time window.
4. Bridge (AC6): the full existing merge/undo suite stays green (dual-path); a legacy snapshot-based undo still works.
5. Non-destruction (AC2): after the merge tap, both entities' 52.1 source records are unchanged.

## 8. Out of scope (explicit)

- ❌ Matcher honoring `keep_separate` / same-source review-only — Story 52.3 (this story only exposes `isKeepSeparate`).
- ❌ Review-panel UI + new IPC channel — Story 52.6.
- ❌ Per-field survivorship / flipping merge to non-destructive display — Story 52.5.
- ❌ Ripping out or migrating legacy merge/undo — dual-path bridge preserves it.

## Open items for the reviewer
- D1 entity-id pair identity; D2 dual-path (no legacy migration now); D3 pairwise `keep_separate` on N-member dismiss; D6 UnionFind extraction to a shared module.
