# Story 52.2: Aggregation-Exceptions Link Store — Merge as a Reversible Rule (foundation)

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user merging or separating duplicate contacts,
I want my decision stored as a rule instead of a destructive operation,
so that I can undo any merge at any time — forever.

**Epic context:** Second of Epic 52's two foundation stories (with 52.1). Together they are the exact surface Epic 53 (Shared Sync Core) depends on and nothing else in this epic (ADR-E4). Story 52.1 gave every source its own immutable raw record; **52.2 makes "these two people are the same" (and "these two are NOT the same") a stored pairwise rule** rather than a destructive row rewrite. The aggregate person is then recomputed from source records (52.1) grouped by the keep-together rules, minus the keep-separate exclusions. Because no source data is destroyed, unmerge is deleting a rule — possible forever, no 90-day window.

**Audience:** Backend only. No renderer changes in this story (the review-panel UI that writes these rules is Story 52.6; the matcher that respects `keep_separate` as a hard negative is 52.3). This story ships the rule store, the recompute, the write/undo APIs, and a bridge that keeps existing `MergeHistoryRepository` undo working through the transition.

**The non-negotiable property:** merging or dismissing is reversible with no time limit (NFR-AR4). Today undo depends on `contact_snapshots` with a TTL (`expires_at`) and a 90-day `historyRetentionDays` window (`DeduplicationConfig.merge.historyRetentionDays: 90`; `MergeHistoryRepository.findUndoable` is time-windowed). After this story, reversibility is structural: the rule exists or it doesn't; deleting it restores both people from their intact source records.

## Acceptance Criteria

1. **AC1 — Aggregation-exceptions rule store (migration).** A migration created via `npm run migration:create` adds an `aggregation_rules` table (name may be refined in review) with at least: `id` (PK), `record_a` (TEXT), `record_b` (TEXT), `rule` (TEXT CHECK IN `('keep_together','keep_separate')`), `created_at`, `created_by`, `source` (how the rule was made — `manual_merge | dismiss | auto | migration`). The pair is stored **canonically ordered** (`record_a < record_b`) with a **UNIQUE constraint on `(record_a, record_b)`** so a pair has at most one rule and upsert/toggle is `ON CONFLICT`-safe (MEMORY.md — UNIQUE required for `ON CONFLICT`). Index on `record_a` and `record_b` for recompute lookups. `down()` drops it.

   > Pair identity: `record_a`/`record_b` reference the identity units this epic aggregates. Confirm in the design whether these are `entities.id` (aggregate persons) or `contact_source_records.id` (raw records). Recommended: **entity ids** (aggregate persons) so the rule survives source-record churn; the epic text says "pairwise rule `(record_a, record_b, keep_together)`" over the two contacts the user merged. Document the choice.

2. **AC2 — Merge writes a `keep_together` rule; both source records stay intact (FR-AR16).** When the user merges two contacts, a `keep_together` rule is written and the aggregate recomputed. Both underlying source records (52.1) remain unchanged — nothing is soft-deleted or rewritten to satisfy the merge. The recomputed aggregate presents as one person.

3. **AC3 — Dismiss writes a `keep_separate` hard negative.** When the user dismisses a duplicate suggestion, a `keep_separate` rule is written and that exact pair is excluded from future matching. The matcher (Story 52.3) will consult this store and never re-surface a `keep_separate` pair — this story provides the store + a query the matcher will call (`isKeepSeparate(a, b)` / `getRulesFor(id)`); wiring into the matcher is 52.3.

4. **AC4 — Unmerge deletes the rule; both reappear with their source data, no time limit (NFR-AR4).** Deleting a `keep_together` rule recomputes the aggregate so both contacts reappear as separate people, each carrying their own source records. This works regardless of how long ago the merge happened — no dependence on `contact_snapshots.expires_at` or the 90-day retention window. A test merges, advances beyond 90 days (simulated), and unmerges successfully.

5. **AC5 — Aggregate recompute is deterministic and rule-driven.** Recompute groups records by the transitive closure of `keep_together` rules (reuse the existing `UnionFind` clustering — `deduplication/clustering/UnionFind.ts`) and excludes any pair with `keep_separate`. Recompute is a pure function of (source records + rules); running it twice yields the same aggregate. `keep_separate` never splits a group that `keep_together` explicitly joined for a different pair — document the precedence rule (an explicit `keep_together(a,b)` wins for that pair; `keep_separate` only blocks _automatic_ joining, it does not tear apart a user-confirmed merge). Confirm this precedence in the design doc and test it.

6. **AC6 — Existing `MergeHistoryRepository` entries remain undo-able through the transition.** Merges recorded under the old model (rows in `merge_history` + `contact_snapshots`) must still be undo-able after this story ships. Provide a bridge: either (a) migrate open/undoable `merge_history` rows into `keep_together` rules (preferred — one undo path going forward), or (b) keep the old undo path alive for pre-existing rows and route new merges through the rule store. Decide in the design doc; whichever is chosen, an integration test proves a pre-transition merge still undoes correctly.

7. **AC7 — No destructive dependence on snapshots for new merges.** New merges done via the rule store do NOT require writing a `contact_snapshots` row to be reversible (snapshots may still be written for audit/history, but reversibility must not depend on them). This is what removes the TTL/90-day limitation.

8. **AC8 — APIs are backend-contract-complete for 52.3 and 52.6.** Expose a service surface the later stories consume: `writeRule(record_a, record_b, rule, meta)`, `deleteRule(record_a, record_b)` (unmerge / un-dismiss), `getRulesFor(id)`, `isKeepSeparate(a, b)`, `recomputeAggregate(id)`. Pair-ordering is normalized inside the service so callers pass ids in any order. No new IPC channel is required in this story unless a test needs it — the review-panel IPC lands in 52.6 (keep the "new `kg:*` channel turns TWO tests red" rule in mind for that story, not this one).

## Tasks / Subtasks

- [ ] **Task 1 — Design decision doc (short) (AC: 1, 5, 6)**
  - [ ] 1.1 Extend or add to the 52.1 design doc: pair identity (entity ids vs source-record ids), `keep_together` vs `keep_separate` precedence, and the `merge_history` bridge strategy (migrate vs dual-path). Get reviewed before code.

- [ ] **Task 2 — Migration + row types (AC: 1)**
  - [ ] 2.1 `npm run migration:create add-aggregation-rules`. Table + canonical-order UNIQUE `(record_a, record_b)` + CHECK on `rule` + indexes; symmetric `down()`.
  - [ ] 2.2 Row type in `src/types/` (snake_case fields, mirror `FieldProvenanceRow`).

- [ ] **Task 3 — `AggregationRuleRepository` + recompute service (AC: 2, 3, 4, 5, 8)**
  - [ ] 3.1 `src/repositories/AggregationRuleRepository.ts` (`IDatabaseAccess`, mirror `FieldProvenanceRepository`): `upsert`, `delete`, `getByRecord(id)`, `getRule(a,b)`, `isKeepSeparate(a,b)`. Normalize pair order (`a < b`) at the boundary so `(x,y)` and `(y,x)` are the same row.
  - [ ] 3.2 Recompute service groups source records by `keep_together` transitive closure via the existing `UnionFind` (`deduplication/clustering/UnionFind.ts`), applies `keep_separate` exclusions, and rebuilds the aggregate. Reuse, do not reimplement, UnionFind.
  - [ ] 3.3 Wire the merge and dismiss code paths to write rules + recompute (AC2/AC3). Locate current merge entry (`EntityMergeService` / `MergeOperationsService`) and dismiss entry (duplicate review) and route through the new service.
  - [ ] 3.4 Register repo in `RepositoryManager`.

- [ ] **Task 4 — `merge_history` bridge (AC: 6, 7)**
  - [ ] 4.1 Implement the chosen bridge from Task 1.1. If migrating: a data migration converts undoable `merge_history` rows to `keep_together` rules (idempotent, guarded). If dual-path: keep `MergeHistoryService.undo` working for legacy rows, route new merges to the rule store.
  - [ ] 4.2 Ensure new merges are reversible without a `contact_snapshots` dependency (AC7).

- [ ] **Task 5 — Tests (AC: 2–7)**
  - [ ] 5.1 Repo unit tests (native-module-free): upsert/toggle idempotency; pair-order normalization; `isKeepSeparate`.
  - [ ] 5.2 Recompute tests: `keep_together` joins; `keep_separate` excludes; transitive closure across 3+ records; determinism (run twice = same); precedence rule (AC5).
  - [ ] 5.3 Unmerge-forever test: merge → simulate > 90 days → delete rule → both reappear with source data (AC4/NFR-AR4).
  - [ ] 5.4 Bridge integration test: a pre-transition `merge_history` merge still undoes correctly (AC6).
  - [ ] 5.5 Non-destruction test: after merge, both source records (52.1) are byte-for-byte unchanged (AC2).

## Dev Notes

### Previous Story Intelligence (52.1 — Raw Source-Record Layer)

- **52.1 delivered `contact_source_records`** (one immutable-ish upsert row per `(connector, remote_id)`) and made the `entities` Contact row the **aggregate view** over those source records, with a per-connector write guard and `provenance`/`observed_at` captured at write. **Depend on this**: the recompute in 52.2 reads source records from `ContactSourceRecordRepository.getByEntity` and reconstitutes the aggregate. Do not reach around it.
- **52.1 set the aggregate contract**: existing reads (`kg.entity.get`, list, graph, search) must return the same shape. 52.2's recompute must uphold that — the aggregate a user sees after a merge is still a normal Contact.
- **52.1's design doc** decided pair-identity-adjacent questions (manual record keying, aggregate materialization). 52.2's pair-identity choice (AC1) must be consistent with it — read that doc first.
- **Repo pattern established**: `IDatabaseAccess` + `prepare`, registered in `RepositoryManager`, snake_case row types in `src/types/`, transaction-participating repos omit try/catch. Mirror it.

### The reversibility model (why rules beat snapshots)

Today's undo (`MergeHistoryRepository` + `contact_snapshots` + `MergeSnapshotService`) is a _restore-from-backup_ model: it works only while the snapshot exists (TTL `expires_at`) and within `historyRetentionDays: 90`. MEMORY.md's rule "Undo flips is_current, never recreate from snapshot" already pushes toward non-destruction. 52.2 completes that: because 52.1 keeps every source record intact, unmerge is just _stop grouping them_ — delete the `keep_together` rule and recompute. No snapshot, no window. Keep snapshots only if you want an audit trail; do not make correctness depend on them.

### keep_together vs keep_separate precedence (get this right)

A user can explicitly merge A and B (`keep_together(A,B)`) and separately dismiss a suggestion between B and C (`keep_separate(B,C)`). Recompute must: group {A,B}; refuse to _auto_-add C to that group; but never let `keep_separate(B,C)` tear apart the user-confirmed {A,B}. The rule: **explicit `keep_together` for a pair always wins for that pair; `keep_separate` blocks automatic joining only.** This mirrors the matcher rule (52.3) "never auto-join two records from the same source → review only" — `keep_separate` is the hard-negative the matcher must honor. Document and test it here so 52.3 can rely on it.

### Files to read before writing (current state)

- `src/repositories/MergeHistoryRepository.ts` — current undo model: `is_undone`, `undone_at`, `findUndoable` (time-windowed), `findRecent (is_undone=0)`. Bridge target.
- `src/services/kg/workflows/merge/MergeHistoryService.ts`, `MergeSnapshotService.ts` — snapshot-based undo you are superseding for new merges.
- `src/services/kg/workflows/merge/MergeOperationsService.ts` + `src/services/kg/workflows/EntityMergeService.ts` — current merge entry points to route through the rule store.
- `src/services/kg/workflows/deduplication/clustering/UnionFind.ts` — reuse for transitive closure of `keep_together`.
- `src/services/kg/workflows/duplicateReview/*` (`DetectionPipeline`, `DuplicateGroupBuilder`) — where a dismiss currently lands; wire `keep_separate` here.
- `src/database/migrations/20251117000000-add-dedup-merge-tables.ts` — the merge_history / contact_snapshots schema you're bridging from, and migration style.

### What this story does NOT do

- ❌ No matcher changes — respecting `keep_separate` as a hard negative and same-source review-only is Story 52.3 (this story only exposes the query).
- ❌ No review-panel UI and no new IPC channel — Story 52.6 writes rules from the panel.
- ❌ No per-field survivorship — the aggregate's _values_ are still decided the current way until Story 52.5; 52.2 only decides _which records group into one person_.
- ❌ No deletion of the old merge/undo code — bridge it, don't rip it out (existing undoable rows must keep working, AC6).

### Project Structure Notes

Files to CREATE: `src/database/migrations/<ts>-add-aggregation-rules.ts`, `src/repositories/AggregationRuleRepository.ts`, a recompute service (e.g. `src/services/kg/workflows/deduplication/AggregateRecomputeService.ts`), row type in `src/types/`, tests.

Files to UPDATE: `src/repositories/RepositoryManager.ts`; merge entry (`EntityMergeService`/`MergeOperationsService`); dismiss entry (`duplicateReview/*`); the bridge in `MergeHistoryService` (dual-path) or a data migration (migrate path).

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 52.2" (lines ~513–530) — FR-AR16, NFR-AR4, ADR-E4 foundation-pair.
- Architecture Review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-5 (two "who wins" engines), O-5 (one reconciliation contract). Positive surprise: "merge-undo is genuinely well built" — bridge it, preserve the good.
- Project context: `_bmad-output/project-context.md` → "Undo flips is_current, never recreate from snapshot"; soft-delete semantics; "Deletion is an event (tombstone)".
- MEMORY.md → "Undo flips is_current, never recreate from snapshot", "ON CONFLICT(col) needs a UNIQUE constraint", "Fix shipped migrations forward, not in place", "Transaction-participating repos omit try/catch".
- Previous story: `_bmad-output/implementation-artifacts/52-1-raw-source-record-layer.md` (source-record store + aggregate contract).

## Open Questions for Architect

1. **Pair identity — entity ids or source-record ids?** (AC1). Recommended entity ids; confirm against 52.1's model.
2. **Bridge strategy — migrate legacy `merge_history` to rules, or dual-path?** (AC6). Migrate is cleaner long-term but riskier once; dual-path is safer but keeps two undo paths. Decide in the design doc.
3. **Do we keep `contact_snapshots` at all?** For audit only, or retire once rules are authoritative? (AC7). If retired, that's a follow-up migration — likely out of scope here.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
