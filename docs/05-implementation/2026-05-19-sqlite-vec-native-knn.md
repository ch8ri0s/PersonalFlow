> **⚠️ SUPERSEDED.** This design plan predates the shipped implementation and
> no longer matches it: it specifies the **L2** distance metric and a
> different `vec_entities` schema/backfill approach. The actual implementation
> uses the **cosine** metric with a similarity-threshold contract. See
> migration `src/database/migrations/20260520000000-create-vec-entities-table.ts`
> and `src/repositories/vector/SqliteVecRepository.ts` for the current,
> authoritative design. Kept for historical context only — do not implement
> against this document.

# sqlite-vec Native KNN — Implementation Plan

> Implementation plan for replacing the current brute-force `vec_distance_l2(...) FROM entities` query path with a dedicated `vec0` virtual table for native KNN. The sqlite-vec extension is already loaded; this proposal completes the integration. Pattern adapted from [girard-g/polaris](https://github.com/girard-g/polaris) (`docs/database.md`).

| Field | Value |
|---|---|
| **Date** | 2026-05-19 |
| **Status** | Reviewed (3 specialists); revised; pending ADR-012 approval before merge |
| **Owner** | _unassigned_ |
| **Reviewers** | `personalflow-backend` ✓, `database-optimizer` ✓, `architect-review` ✓ (all 2026-05-19) |
| **Effort** | ~6–8 days (1 engineer) — bumped from 3–4d after review surfaced scope. See §5. |
| **Depends on** | ADR-012 (`docs/architecture-decisions/ADR-012-vector-index-projection.md`) drafted in this PR; `IVectorRepository` contract revision; extension loaded |
| **Related** | `docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md` (composes with vector arm — see §6.9 backward-compat) |
| **Risk** | High — touches write path for embeddings; activates dead code path; changes a public contract |

> **Review history.** Initial draft 2026-05-19. Three-agent parallel review (DB, backend, architect) the same day surfaced **two BLOCKERs** (rowid-based JOIN is unsafe because `entities.id` is TEXT PRIMARY KEY → rowid renumbers on `VACUUM`; `SqliteVecRepository` is currently dead code so the perf claim is unmeasurable against today's runtime), **eight HIGH-severity gaps** (cosine metric silently changes the dedupe-score contract; soft-deleted rows can starve KNN results; migration backfill blocks startup; encryption export path leaves `vec_entities` empty; validator semantics are unspecified; trigger fires on `AFTER UPDATE OF embedding` miss `is_current` flips; no telemetry; documentation rewrite scope was underestimated), and a **governance flag** (this change requires an ADR per ADR-008). Sections 3.0–3.11, 4, 5, 6, 7 were rewritten or expanded. ADR-012 added as a sibling artifact in `docs/architecture-decisions/`.

---

## 1. Current State

### What exists today

- `sqlite-vec` extension is loaded at DB open by `src/main/db/helpers/vector-extension-loader.ts`
- Embeddings stored as **BLOB columns on `entities`** (`embedding`, `embedding_model`, `embedding_dimensions`, etc.)
- `SqliteVecRepository.searchSimilar()` (`src/repositories/vector/SqliteVecRepository.ts:39`) executes:
  ```sql
  SELECT id, vec_distance_l2(embedding, ?) AS distance
  FROM entities
  WHERE embedding IS NOT NULL AND is_current = 1
    [+ optional type filter, threshold]
  ORDER BY distance ASC LIMIT ?
  ```

### What's wrong with this

This is **O(n) brute-force over every entity row** every query. The extension is loaded but its primary feature — the `vec0` virtual table with native KNN indexing — is **unused**. The repo header even admits it:

> "Provides brute-force vector similarity search (O(n) complexity) … For datasets >50K entities, consider upgrading to vectorlite (HNSW indexing)"

Polaris uses the same extension but goes the other way: it creates a `vec_chunks` virtual table parameterised on embedding dimension and lets sqlite-vec handle KNN natively via `MATCH` queries with the `k` parameter. This is the intended use of `vec0`.

### Why it matters

| Entity count | Current p50 | Current p95 (estimated from header) |
|---|---|---|
| 1K | ~5–10 ms | ~20 ms |
| 10K | ~10–20 ms | ~50 ms |
| 100K | ~50–100 ms | ~200 ms+ |

For an active PersonalFLOW user with multi-tab semantic search, dedupe scans, and a future hybrid path (firing FTS + vector in parallel on every keystroke), the brute-force pattern is the dominant cost. Native sqlite-vec KNN brings query cost roughly proportional to `k`, not `n`.

---

## 2. Goal

Introduce a `vec_entities` virtual table populated in lockstep with `entities.embedding`, and rewrite `SqliteVecRepository.searchSimilar()` to query it natively via `MATCH`. The BLOB column on `entities` stays (read-only mirror, useful for inspection and the existing metadata pipeline), but the **authoritative read path for KNN** becomes the virtual table.

### Non-goals

- Removing the BLOB column from `entities` (keep for now; revisit in a later cleanup story — explicit sunset commitment in §7 open Q5)
- Switching to a different vector backend (vectorlite, LanceDB) — that's a separate decision documented in `IVectorRepository` interface comments
- Adding HNSW indexing (sqlite-vec doesn't expose it yet; brute-force inside `vec0` is still meaningfully faster than the table scan because it skips JS↔SQL round-trips and operates on a packed vector store)

### 2.1 Architectural rationale

This change is a query-path optimization, **not a data-model change**. The Knowledge Graph remains three tables (`entities`, `relations`, `observations`). `vec_entities` is an internal projection of `entities.embedding` maintained by SQL triggers — directly analogous to the existing `entities_fts` FTS5 virtual table introduced by `FullTextSearchService` (`src/services/kg/search/FullTextSearchService.ts:200-260`). It does not introduce a new entity type, relation type, observation type, facade, service, IPC channel, or plugin capability.

The `entities.embedding` BLOB column remains the **canonical write target**. All embedding writes flow through `EntityRepository.updateEmbedding` / `updateEmbeddingFull`; the triggers project the BLOB into `vec_entities` automatically. Direct writes to `vec_entities` from outside the trigger path are forbidden; an architecture test (§4 file plan) asserts no such writes exist in `src/`.

Per ADR-008 (Architecture Governance), this change requires an ADR because it (a) introduces a new storage surface, (b) changes the `IVectorRepository` public contract, and (c) establishes a dual-storage transitional pattern with consistency invariants. ADR-012 (`docs/architecture-decisions/ADR-012-vector-index-projection.md`) lands as a prerequisite of merge.

---

## 3. Design

### 3.0 Pre-conditions and invariants

This plan assumes:

1. **`entities` is a rowid-table, not `WITHOUT ROWID`** — verified in migration `20251001000000-create-kg-core-tables.ts`. ✓
2. **Soft-delete updates `is_current = 0` in place** — verified in `EntityCRUDRepository.softDelete` (`src/repositories/entity/EntityCRUDRepository.ts:226-236`). ✓
3. **`entities.id` is `TEXT PRIMARY KEY`, so the auto-assigned rowid is NOT stable across `VACUUM`** — confirmed against SQLite docs and the well-known `asg017/sqlite-vss#34` issue. The codebase explicitly exposes `vacuum()` via `src/types/services.ts:131` and runs it in `src/plugins/apple-contacts/services/AppleContactsPerformance.ts:275`. **This plan therefore keys `vec_entities` on `entity_id TEXT`, not rowid** — see §3.1.
4. **Embeddings are L2-normalised** by the transformer pipeline (`src/services/kg/transformers/embeddings/EmbeddingService.ts:35` uses `normalize: true`). Cosine distance is therefore a valid metric — but see §3.10 for the metric decision.
5. **`SqliteVecRepository` is currently uninstantiated** — `RepositoryManager.initialize()` (`src/repositories/RepositoryManager.ts:30-48`) never assigns `vectorRepository`. Activating it (this PR or follow-up) flips `EntityEmbeddingService.isAvailable()` to `true`, which then triggers `EmbeddingBackfillService.backfillAll()` for existing users. See §3.8.

### 3.1 Schema (revised)

```sql
-- entity_id: TEXT metadata column joinable back to entities.id (PRIMARY KEY).
-- Keying on entity_id (not rowid) protects against rowid renumbering on VACUUM.
--
-- is_current: INTEGER metadata column. Used as a KNN-time pre-filter so the
-- top-k result set is never starved by soft-deleted rows (see §3.9).
--
-- embedding: 384-dim float32 vector. Dimension matches Xenova/all-MiniLM-L6-v2.
-- distance metric is chosen in §3.10 (L2 for v1 to preserve consumer contract).
CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities USING vec0(
  entity_id  TEXT,
  is_current INTEGER,
  embedding  float[384] distance_metric=L2
);
```

Notes:
- vec0 metadata columns (`entity_id`, `is_current`) support `=`, `!=`, `<`, `<=`, `>`, `>=` constraints during the KNN scan (per `vec0.md#metadata`). The `is_current = 1` filter is applied **inside** KNN, not post-filter — eliminating the result-saturation failure mode the original plan ignored.
- vec0 metadata columns do not enforce uniqueness. The migration's backfill must be idempotent (DELETE-then-INSERT, see §5 Task 1).
- The embedding column accepts a raw little-endian float32 BLOB of length `dim × 4 = 1536` bytes. Mismatched lengths cause vec0 to throw on insert, which would propagate up and fail the parent `UPDATE entities`. The triggers therefore include a `LENGTH(new.embedding) = 1536` guard.

### 3.2 Read path (revised)

```sql
-- Primary KNN query used by SqliteVecRepository.searchSimilar.
SELECT v.entity_id AS id, v.distance
FROM vec_entities v
WHERE v.embedding MATCH ?
  AND k = ?
  AND v.is_current = 1
ORDER BY v.distance ASC;
```

When type filtering is required, JOIN to `entities` **after** the KNN and over-fetch to cover post-filter drops:

```sql
WITH knn AS (
  SELECT v.entity_id AS id, v.distance
  FROM vec_entities v
  WHERE v.embedding MATCH ? AND k = ? AND v.is_current = 1
)
SELECT knn.id, knn.distance
FROM knn
JOIN entities e ON e.id = knn.id
WHERE e.type = ?
ORDER BY knn.distance
LIMIT ?;
```

Constraints on the MATCH operand:
- `k = ?` must bind to an integer literal — vec0 parses it eagerly during query planning. Cannot be `k = ? AND k > 0` or similar.
- The embedding parameter accepts either a JSON array string or a 4-byte-aligned BLOB. From Node.js with better-sqlite3, the canonical form is `Buffer.from(float32Array.buffer)` (matches the existing pattern at `SqliteVecRepository.ts:49`).
- Distance threshold filtering must be a post-filter on the SELECT (`WHERE knn.distance < ?` in the CTE wrapper) — vec0 doesn't accept `distance < ?` constraints during the KNN scan.

The result-row contract `{ id: string, distance: number, similarity: number }` is preserved. `similarity = 1 / (1 + distance)` continues to apply because we stay on L2 (§3.10).

### 3.3 Write path (revised)

Three SQL triggers keep `vec_entities` in sync with `entities.embedding`. Critical corrections from the review:

- All triggers are keyed on `entity_id`, not rowid (per §3.0 invariant 3)
- The UPDATE trigger fires on `AFTER UPDATE` (plain) instead of `AFTER UPDATE OF embedding`, because `is_current` flips do not change the embedding column but still need to be reflected in `vec_entities`
- All triggers include a `LENGTH(new.embedding) = 1536` guard so a corrupt or wrong-dimension BLOB silently skips rather than failing the parent UPDATE
- The INSERT trigger gates on both `embedding IS NOT NULL` AND `is_current = 1`, matching the canonical filter used by the migration backfill and the FTS5 trigger pattern

| Entity event | Trigger action |
|---|---|
| INSERT with embedding AND `is_current = 1` | INSERT into `vec_entities` (length-guarded) |
| UPDATE that changes embedding | DELETE old → INSERT new (length-guarded; via `vec_entities_update`) |
| UPDATE setting `is_current = 0` (soft delete) | DELETE from `vec_entities` (KNN pre-filter stays consistent) |
| UPDATE setting `is_current = 1` (undelete within window) | INSERT into `vec_entities` (via DELETE-then-INSERT idempotency) |
| UPDATE setting `embedding = NULL` (cleared) | DELETE from `vec_entities` (INSERT branch skipped by WHERE) |
| DELETE (hard delete, CASCADE) | DELETE from `vec_entities` |

The trigger bodies are the canonical implementations specified in §5 Task 1 (full TypeScript migration body, including the `LENGTH(new.embedding) = ?` guard).

### 3.4 Migration philosophy — non-blocking backfill

The migration creates the virtual table + triggers only. **Backfill is delegated to a post-init service** (`VecIndexBackfillService`, mirroring the existing `EmbeddingBackfillService` pattern at `src/services/kg/embedding/EmbeddingBackfillService.ts`) so app startup is not blocked.

Why: migrations run synchronously inside `MainDatabaseService.initialize()` (`src/main/db/MainDatabaseService.ts:164`) wrapped in `BEGIN/COMMIT` by the umzug runner (`src/database/migrationConfig.ts:194-201`). For a user with 100K entities × 384 floats × 4 bytes = ~150 MB of embedding data, a single `INSERT INTO vec_entities SELECT ... FROM entities` blocks the renderer for tens of seconds. ADR-003 documented a precedent of this exact failure mode on `apple_sync_state`. PersonalFLOW's UX expectation ("<200ms modal load") makes startup-blocking unacceptable.

The migration does:
1. `CREATE VIRTUAL TABLE vec_entities` (idempotent via `IF NOT EXISTS`)
2. Create the three triggers (idempotent)
3. Run a **small** parity check on entities with embeddings (skip if count > threshold to avoid scanning very large DBs at migration time)

`VecIndexBackfillService` runs post-init, async, chunked (5000 rows per chunk via keyset pagination on `entities.id`), idempotent (compares `COUNT(vec_entities WHERE is_current=1)` to expected; backfills the gap; sets a `metadata.vec_table_backfilled_at` timestamp to mark completion). During backfill, `vec_entities` returns partial results — hybrid search (PR #466) gracefully degrades since the FTS arm is unaffected; pure semantic search is slower until backfill completes, never wrong.

The full migration body, including a defensive `DELETE FROM vec_entities` on second invocation (in case a prior partial migration left rows) and the chunked-backfill code path used by both the migration's small fast-path and the post-init service, is in §5 Task 1.

### 3.5 Validator (revised)

The validator runs **after** migrations have applied (so `vec_entities` exists on installs that already migrated) but **before** `RepositoryManager` instantiates `SqliteVecRepository`. Slot in `MainDatabaseService.initialize()` between line 164 (`runMigrations`) and the post-init service wire-up.

Returns a **discriminated status**, never throws:

```typescript
type VecTableStatus =
  | { status: 'ready'; expectedDim: number; actualDim: number; rowCount: number }
  | { status: 'pending-backfill'; rowCount: number; expectedRowCount: number }
  | { status: 'dimension-mismatch'; expectedDim: number; actualDim: number }
  | { status: 'extension-unavailable' }
  | { status: 'table-missing' };
```

- `ready` → composition root proceeds; `SqliteVecRepository` activates the native KNN path
- `pending-backfill` → composition root activates `VecIndexBackfillService` and logs progress; `SqliteVecRepository` still works (returns partial results)
- `dimension-mismatch` → set `vectorSearchEnabled = false`, log actionable error, expose to UI so user can choose to regenerate embeddings (do NOT throw — would brick app for users who downloaded a model upgrade)
- `extension-unavailable` → existing degraded-mode behaviour (FTS-only); already handled
- `table-missing` → migration didn't run or rolled back; fall through to fallback path

Dimension detection: query `SELECT DISTINCT embedding_dimensions FROM entities WHERE embedding IS NOT NULL AND is_current = 1 AND embedding_dimensions IS NOT NULL`. If count > 1, treat as `dimension-mismatch`; surface all observed dimensions in the log.

### 3.6 Interface contract — metric-agnostic similarity

`IVectorRepository.VectorSearchResult.distance` is implementation-specific (L2 today, could be cosine, could be something else under a future backend). The current callers — `SemanticSearchService.ts:161-163` and `DuplicateSearchService.ts:281-284` — both encode the L2-derived `distance = (1/similarity) - 1` identity, leaking sqlite-vec's choice into consumer code.

This PR revises the interface to **expose similarity only**. `distance` is demoted to `@deprecated`:

```typescript
export interface VectorSearchResult {
  /** Entity ID. */
  id: string;

  /**
   * Normalized similarity score in [0, 1]. 1 = identical, 0 = maximally dissimilar.
   * Metric-agnostic: the implementation chooses the underlying distance function
   * and applies the appropriate normalization.
   */
  similarity: number;

  /**
   * @deprecated Implementation-specific scalar (L2 distance today; will change
   * when the backend changes). Do not derive thresholds from this value — use
   * `similarity` and `VectorSearchOptions.similarityThreshold` instead.
   */
  distance?: number;
}

export interface VectorSearchOptions {
  limit?: number;
  entityType?: EntityType;
  /**
   * Inclusive lower bound for similarity. Replaces the deprecated
   * `distanceThreshold` option (which assumed L2 semantics).
   */
  similarityThreshold?: number;
  /** @deprecated Use `similarityThreshold`. */
  distanceThreshold?: number;
}
```

Consumer migrations bundled in this PR:
- `SemanticSearchService.semanticSearch` (`SemanticSearchService.ts:161-163`): replace the `1/sim - 1` derivation with a direct pass-through of `similarity_threshold` as `similarityThreshold`.
- `DuplicateSearchService.findVectorDuplicates` (`DuplicateSearchService.ts:281-284`): same change.

The deprecated paths remain functional for one release to give external consumers (none in production today) time to migrate.

### 3.7 Composition root wiring

`SqliteVecRepository` is currently dead code (`RepositoryManager.vectorRepository` at `src/repositories/RepositoryManager.ts:30-48` is never assigned). This PR wires it:

```typescript
// src/repositories/RepositoryManager.ts
async initialize(): Promise<void> {
  if (this.initialized) return;
  this.entityRepository = new EntityRepository(this.db);
  this.relationRepository = new RelationRepository(this.db);

  // NEW — gated on extension load AND table readiness
  const vecStatus = this.db.getVecTableStatus();
  if (vecStatus.status === 'ready' || vecStatus.status === 'pending-backfill') {
    const { SqliteVecRepository } = await import('./vector/SqliteVecRepository');
    this.vectorRepository = new SqliteVecRepository(this.db);
  } else {
    logger.warn('Vector search disabled', { status: vecStatus.status });
  }

  this.initialized = true;
}
```

**Behavioural consequences that MUST be called out in release notes:**
- `EntityEmbeddingService.isAvailable()` (`src/services/kg/EntityEmbeddingService.ts:93-95`) flips from `false` to `true` for fresh installs and any existing user who runs the migration.
- `EmbeddingBackfillService.backfillAll()` (`src/services/kg/embedding/EmbeddingBackfillService.ts:76-79`) starts executing — this is a separate, much heavier backfill (generates embeddings via the local model) than the `vec_entities` data backfill in §3.4.
- `SemanticSearchService.vectorSemanticSearch` (`src/services/kg/search/SemanticSearchService.ts:134-139`) starts returning real results instead of `[]`.
- `DuplicateSearchService.findVectorDuplicates` (`src/services/kg/search/DuplicateSearchService.ts:247-250`) takes the vector path on first attempt instead of falling through to fuzzy matching.

**Decision required before merge** (open question §7.A): gate the `RepositoryManager` wiring behind a settings flag (`ai.vector_search.enabled`) for existing users, default `true` for fresh installs? Recommendation: yes — provides a kill switch and avoids surprising existing users with a multi-minute embedding backfill.

### 3.8 Soft-delete invariant

User-facing invariant: **soft-deleted entities never appear in any search result, including vector KNN.** Enforced by the `is_current = 1` metadata-column filter in the KNN query (§3.2), backed by triggers that DELETE the `vec_entities` row when `entities.is_current` flips to 0 (§3.3).

This is a tighter implementation than the original plan (which kept soft-deleted rows in `vec_entities` and post-filtered via JOIN, exposing a starvation failure mode where the top-k closest vectors are all soft-deleted). Tests in `tests/integration/database/vec-entities-sync.integration.test.ts` (§4) explicitly assert that soft-deleted entities never appear in `searchSimilar` results across all callers.

### 3.9 Distance metric decision — L2 for v1

**Choice: stay on L2 (`distance_metric=L2`).** Rationale:

1. **Preserves the existing `similarity = 1 / (1 + distance)` formula** at `SqliteVecRepository.ts:90`. No call-site arithmetic changes beyond the interface migration in §3.6.
2. **Preserves existing dedupe threshold semantics.** `DuplicateSearchService.findVectorDuplicates` (`DuplicateSearchService.ts:281-284`) uses a 0.85 similarity threshold tuned against L2 distance. Switching to cosine silently shifts which pairs match — a product-quality regression the dedupe target (<5% duplicate rate per product vision) cannot absorb without a rebaseline.
3. **vec0 perf is unaffected by the metric choice.** sqlite-vec's KNN cost is dominated by packed storage layout, not by the L2-vs-cosine inner loop. The perf win is the same.
4. **Embeddings ARE L2-normalised** (per `EmbeddingService.ts:35`, `normalize: true`). With unit vectors, cosine and L2 are monotonically related — switching metrics later (after the interface revision in §3.6 lands and an explicit rebaseline of dedupe thresholds is documented) becomes a clean refactor.

Cosine is captured as a follow-up in §7 open question 7.B.

### 3.10 Observability

- Histogram `vector_search_duration_ms` with labels `{path: 'vec_entities' | 'brute_force_fallback', has_type_filter: bool, has_threshold: bool}` — emit on every `SqliteVecRepository.searchSimilar` call via `MetricsMiddleware.recordHistogram`.
- Counter `vector_search_total` with the same labels plus `status: 'success' | 'error'`.
- Widen `trackSearchOperation` union (`src/utils/metrics/MetricsMiddleware.ts:377`) to include `'vector_knn'`.
- Extend `SqliteVecRepository.healthCheck()` (currently probes `SELECT vec_version()` only — `src/repositories/vector/SqliteVecRepository.ts:192-203`) to also probe `SELECT count(*) FROM vec_entities LIMIT 1`, distinguishing "extension missing" from "table missing".
- Remove `this.metrics.totalIndexed++` from the now-truly-no-op `indexEmbedding` / `batchIndex` methods — counting "times a no-op was called" is a lie post-trigger.

These metrics make the ≥3× p95 perf claim verifiable on real user data, not only on the synthetic 10K-row benchmark.

### 3.11 Encryption export interaction

`DatabaseEncryptionService.exportToPlaintext` (`src/services/database/security/DatabaseEncryptionService.ts:271-281`) currently does: copy tables → copy virtual tables → copy indexes/triggers. After this PR, the export ordering creates an empty `vec_entities` because the virtual table is created AFTER `entities` is copied, and the triggers don't fire on the historical copy.

Fix path: expose a `repopulateVecEntities()` helper that the export calls after `copyVirtualTables`. Same code as the post-init backfill. This is a one-line change in `DatabaseEncryptionService.exportToPlaintext`, but it MUST be in scope for this PR — otherwise users who run encryption export get a silently-empty vector index on the target DB.

---

## 4. File Plan (revised)

> Substantially expanded after review. Original draft: 5 NEW + 4 MODIFY. Revised: 11 NEW + 9 MODIFY. The growth is concentrated in (a) the ADR + composition-root wiring + interface revision called out by all three reviewers, (b) the post-init backfill service, (c) consumer-side migration to the metric-agnostic interface, (d) the encryption-export fix, (e) architecture-test gate for write discipline.

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `docs/architecture-decisions/ADR-012-vector-index-projection.md` | ADR per ADR-008 governance. Establishes BLOB-as-canonical write target, `vec_entities` as internal projection, metric-agnostic `IVectorRepository`. **Prerequisite of merge.** |
| **NEW** | `src/database/migrations/20260520000000-create-vec-entities-table.ts` | Create virtual table + triggers only; small fast-path backfill (skip if entity count > 5000). See §5 Task 1 for full body. |
| **NEW** | `src/services/kg/embedding/VecIndexBackfillService.ts` | Post-init async chunked backfill (5000 rows/chunk via keyset pagination). Mirrors `EmbeddingBackfillService` pattern. Idempotent via `metadata.vec_table_backfilled_at` flag. |
| **NEW** | `src/main/db/helpers/vec-table-validator.ts` | Discriminated-status validator (§3.5). Returns one of `ready` / `pending-backfill` / `dimension-mismatch` / `extension-unavailable` / `table-missing`. Never throws. |
| **NEW** | `tests/unit/repositories/vector/SqliteVecRepository.native.test.ts` | New KNN path tests: correct distance ordering, type filter, threshold, zero-vector probe, empty result, length-mismatch BLOB rejected. |
| **NEW** | `tests/integration/database/vec-entities-sync.integration.test.ts` | Trigger behaviour: insert/update/delete propagation; soft-delete REMOVES from vec_entities (per §3.8 invariant); undelete RESTORES; embedding-NULL clears; hard-delete CASCADE. |
| **NEW** | `tests/integration/database/vec-entities-vacuum.integration.test.ts` | Run `VACUUM` mid-test; assert KNN still returns correct entity IDs. Guards against the rowid-renumbering regression (would have been BLOCKER #1 with the original schema). |
| **NEW** | `tests/integration/repositories/vector/SqliteVecRepository.integration.test.ts` | End-to-end: real DB + extension + triggers + repo. Confirms `{ id, similarity }` contract preserved across `SemanticSearchService`, `DuplicateSearchService`, `EmbeddingHealthCheck`. |
| **NEW** | `tests/integration/database/vec-entities-encryption.integration.test.ts` | Open encrypted DB → run migration → close → reopen → assert KNN works and parity holds. Validates SQLCipher + vec0 + WAL interaction. |
| **NEW** | `tests/integration/performance/vec-knn-benchmark.test.ts` | 10K-entity seeded benchmark (see §5 Task 5). Asserts p95 ≤ 5ms, Jaccard overlap ≥ 0.9 vs. brute-force baseline. |
| **NEW** | `tests/unit/architecture/vec-entities-write-discipline.test.ts` | Architecture gate (per ADR-008): no direct `INSERT/UPDATE/DELETE` on `vec_entities` outside trigger path in `src/`. Static analysis via grep + AST check. |
| **MODIFY** | `src/repositories/interfaces/IVectorRepository.ts` | Add `similarity` as canonical scalar; demote `distance` to `@deprecated`. Add `similarityThreshold` option; deprecate `distanceThreshold`. Update interface comment to reflect metric-agnostic contract. |
| **MODIFY** | `src/repositories/vector/SqliteVecRepository.ts` | Rewrite `searchSimilar` to use vec0 MATCH/k against `vec_entities`. Annotate `indexEmbedding` / `batchIndex` / `deleteIndex` / `batchDelete` / `rebuildIndex` / `isIndexed` / `getIndexedCount` as `@deprecated` (now true no-ops; trigger does the work). Remove `this.metrics.totalIndexed++` lies. Extend `healthCheck` to probe `vec_entities`. Update file-header docblock. |
| **MODIFY** | `src/repositories/RepositoryManager.ts` | Instantiate `SqliteVecRepository` when extension is loaded AND `vec-table-validator` returns `ready` or `pending-backfill`. Gate behind `ai.vector_search.enabled` settings flag for existing users. |
| **MODIFY** | `src/services/kg/search/SemanticSearchService.ts:161-163` | Replace `1/sim - 1` distance derivation with direct `similarityThreshold` pass-through. |
| **MODIFY** | `src/services/kg/search/DuplicateSearchService.ts:281-284` | Same as SemanticSearchService. |
| **MODIFY** | `src/services/kg/embedding/EmbeddingHealthCheck.ts:46-56` | Probe with normalized fixed-seed random vector instead of zero vector (zero vector under cosine is NaN; under L2 is fine but the probe should be future-proof). |
| **MODIFY** | `src/main/db/MainDatabaseService.ts:151-169` | After `runMigrations`, call `validateVecTable`. Add `getVecTableStatus()` method on the service. Existing `isVectorSearchEnabled()` becomes `isVectorSearchEnabled() && isVecTableReady()`. |
| **MODIFY** | `src/services/database/security/DatabaseEncryptionService.ts:271-281` | After `copyVirtualTables`, call `repopulateVecEntities` helper. Without this, encryption export silently produces an empty `vec_entities` on the target DB (§3.11). |
| **MODIFY** | `src/utils/metrics/MetricsMiddleware.ts:377` | Widen `trackSearchOperation` union: `'semantic' \| 'keyword' \| 'duplicate' \| 'vector_knn'`. Required for §3.10 instrumentation. |
| **MODIFY** | `docs/04-specification/04-vector-architecture.md` | **Substantial rewrite.** The doc is 617 lines and most of it describes the BLOB-only path (TS-side cosine computation, brute-force scan). Split into "Storage" (BLOB, unchanged canonical write target) + "Query path" (vec0 native KNN, new). |

**Total: 11 new files, 9 modifications, 1 migration, 1 ADR.** No new npm dependencies.

Out of scope for this PR (called out in §7 open questions):
- Adding `type` as a vec0 metadata column for KNN-time type filtering (defer to v2 once usage telemetry shows type filtering dominates)
- Removing the `entities.embedding` BLOB column (defer to a follow-up after one release of co-existence; tracked as ADR-012 compatibility-layer exit condition)
- Adopting vectorlite or LanceDB for HNSW (defer until entity counts exceed 100K in real user data)
- `PRAGMA auto_vacuum = INCREMENTAL` (defer to a separate precursor migration)

---

## 5. Task Breakdown (revised)

> The original 5-task draft is incomplete. Revised plan is 8 tasks, ordered by dependency: ADR first (prerequisite of merge), interface revision second (decoupled, can run in parallel), then schema + triggers + validator + wiring + tests + benchmark + doc rewrite.

### Task 0 — ADR-012 (prerequisite of merge)

Draft `docs/architecture-decisions/ADR-012-vector-index-projection.md`. Use ADR-011 as the format template. Content:
- Context: brute-force O(n), extension loaded but vec0 unused, product target 50K+ entities
- Decision: BLOB on `entities` remains canonical write target; `vec_entities` is internal projection maintained by triggers; `IVectorRepository` exposes `similarity` only; backfill is post-init not in-migration
- Compatibility layer table (per ADR-008): `entities.embedding` BLOB + `VectorSearchResult.distance` both with explicit exit conditions
- Consequences: positive/negative/neutral as captured by the architect review

ADR must be reviewed and approved before this PR merges. Land in the same PR.

### Task 1 — `IVectorRepository` interface revision (can run in parallel with Task 2)

This is a contract-only change with consumer migrations. Order:
1. Update `IVectorRepository.ts` per §3.6 — add `similarity`-canonical fields, deprecate `distance` / `distanceThreshold`.
2. Update `SemanticSearchService.ts:161-163` and `DuplicateSearchService.ts:281-284` to use `similarityThreshold` directly (no L2-specific arithmetic).
3. Update existing brute-force `SqliteVecRepository.searchSimilar` to emit both `similarity` AND deprecated `distance` so the interface revision can land before the schema change.

Proves the contract change is consumer-safe on the existing path before coupling it to the new vec0 work.

### Task 2 — Migration + triggers (TDD)

Write tests first. Then the migration. The complete TypeScript body, from the DB review:

```typescript
// src/database/migrations/20260520000000-create-vec-entities-table.ts
import type BetterSqlite3 from 'better-sqlite3';
type Database = BetterSqlite3.Database;

const EMBEDDING_DIMENSIONS = 384;             // Xenova/all-MiniLM-L6-v2
const EMBEDDING_BYTES = EMBEDDING_DIMENSIONS * 4;  // float32 = 4 bytes per dim
const FAST_PATH_THRESHOLD = 5000;             // Defer larger backfills to post-init

export async function up(db: Database): Promise<void> {
  console.log('[create-vec-entities] starting');

  // Guard: extension must be loaded.
  try {
    const ver = db.prepare('SELECT vec_version() AS v').get() as { v: string };
    console.log(`[create-vec-entities] sqlite-vec ${ver.v}`);
  } catch {
    throw new Error(
      'sqlite-vec extension not loaded. Aborting migration — vec_entities cannot be created.',
    );
  }

  // Guard: dimension drift detection.
  const dims = db.prepare(`
    SELECT DISTINCT embedding_dimensions FROM entities
    WHERE embedding IS NOT NULL AND is_current = 1 AND embedding_dimensions IS NOT NULL
  `).all() as Array<{ embedding_dimensions: number }>;

  if (dims.some(d => d.embedding_dimensions !== EMBEDDING_DIMENSIONS)) {
    throw new Error(
      `[create-vec-entities] Multiple embedding dimensions detected: ` +
      `${dims.map(d => d.embedding_dimensions).join(', ')}. ` +
      `Expected only ${EMBEDDING_DIMENSIONS}. ` +
      `Regenerate embeddings via EmbeddingBackfillService before installing vec0.`,
    );
  }

  // 1. Create vec0 virtual table.
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities USING vec0(
      entity_id  TEXT,
      is_current INTEGER,
      embedding  float[${EMBEDDING_DIMENSIONS}] distance_metric=L2
    );
  `);

  // 2. Defensive: clear table if a prior partial migration left rows
  const existingCount = (db.prepare('SELECT COUNT(*) AS c FROM vec_entities').get() as { c: number }).c;
  if (existingCount > 0) {
    console.log(`[create-vec-entities] vec_entities has ${existingCount} stale rows — clearing`);
    db.exec('DELETE FROM vec_entities;');
  }

  // 3. Fast-path backfill only if entity count is small. Otherwise defer to
  //    VecIndexBackfillService (post-init, chunked, non-blocking).
  const eligibleCount = (db.prepare(`
    SELECT COUNT(*) AS c FROM entities
    WHERE embedding IS NOT NULL AND is_current = 1 AND LENGTH(embedding) = ?
  `).get(EMBEDDING_BYTES) as { c: number }).c;

  if (eligibleCount <= FAST_PATH_THRESHOLD) {
    console.log(`[create-vec-entities] fast-path backfill of ${eligibleCount} rows`);
    db.prepare(`
      INSERT INTO vec_entities(entity_id, is_current, embedding)
      SELECT id, is_current, embedding FROM entities
      WHERE embedding IS NOT NULL AND is_current = 1 AND LENGTH(embedding) = ?
    `).run(EMBEDDING_BYTES);
  } else {
    console.log(
      `[create-vec-entities] ${eligibleCount} rows eligible — deferring backfill ` +
      `to VecIndexBackfillService (chunked, non-blocking)`,
    );
  }

  // 4. Triggers. Three flavours: insert / update (any column) / delete.
  //    Critical: UPDATE trigger uses 'AFTER UPDATE' (not 'AFTER UPDATE OF embedding')
  //    so is_current flips are reflected even when embedding does not change.
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS vec_entities_insert
    AFTER INSERT ON entities
    WHEN new.embedding IS NOT NULL
      AND new.is_current = 1
      AND LENGTH(new.embedding) = ${EMBEDDING_BYTES}
    BEGIN
      INSERT INTO vec_entities(entity_id, is_current, embedding)
        VALUES (new.id, new.is_current, new.embedding);
    END;
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS vec_entities_update
    AFTER UPDATE ON entities
    BEGIN
      DELETE FROM vec_entities WHERE entity_id = old.id;
      INSERT INTO vec_entities(entity_id, is_current, embedding)
        SELECT new.id, new.is_current, new.embedding
        WHERE new.embedding IS NOT NULL
          AND new.is_current = 1
          AND LENGTH(new.embedding) = ${EMBEDDING_BYTES};
    END;
  `);

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS vec_entities_delete
    AFTER DELETE ON entities
    BEGIN
      DELETE FROM vec_entities WHERE entity_id = old.id;
    END;
  `);

  // 5. Fast-path parity check (only if we ran the fast-path backfill).
  if (eligibleCount <= FAST_PATH_THRESHOLD) {
    const expected = eligibleCount;
    const actual = (db.prepare(
      'SELECT COUNT(*) AS c FROM vec_entities WHERE is_current = 1',
    ).get() as { c: number }).c;
    if (expected !== actual) {
      throw new Error(
        `[create-vec-entities] parity check failed: expected ${expected}, got ${actual}`,
      );
    }
    console.log(`[create-vec-entities] complete — ${actual} embeddings indexed`);
  } else {
    console.log('[create-vec-entities] complete — backfill deferred to post-init service');
  }
}

export async function down(db: Database): Promise<void> {
  db.exec('DROP TRIGGER IF EXISTS vec_entities_insert;');
  db.exec('DROP TRIGGER IF EXISTS vec_entities_update;');
  db.exec('DROP TRIGGER IF EXISTS vec_entities_delete;');
  db.exec('DROP TABLE IF EXISTS vec_entities;');
}
```

### Task 3 — `VecIndexBackfillService`

New service mirroring `EmbeddingBackfillService` (`src/services/kg/embedding/EmbeddingBackfillService.ts`):
- Chunked (5000 rows per chunk) via keyset pagination on `entities.id`
- Idempotent (compares `COUNT(vec_entities WHERE is_current=1)` to expected)
- Emits progress events via the existing notification system
- Sets `metadata.vec_table_backfilled_at` timestamp on completion
- Wired into the composition root to run automatically after `MainDatabaseService.initialize()` if validator returns `pending-backfill`

### Task 4 — Validator + composition-root wiring

- Create `vec-table-validator.ts` per §3.5 (returns discriminated status, never throws)
- Wire into `MainDatabaseService.initialize()` after `runMigrations`; expose `getVecTableStatus()` and `isVecTableReady()`
- Update `RepositoryManager.initialize()` per §3.7 to instantiate `SqliteVecRepository` when status is `ready` or `pending-backfill`, gated behind `ai.vector_search.enabled` settings flag

### Task 5 — Rewrite `searchSimilar`

```typescript
// src/repositories/vector/SqliteVecRepository.ts
async searchSimilar(
  embedding: Float32Array,
  options?: VectorSearchOptions,
): Promise<VectorSearchResult[]> {
  const startTime = performance.now();
  const limit = options?.limit ?? 20;
  const embeddingBuffer = Buffer.from(embedding.buffer);

  // similarityThreshold (new, preferred) takes precedence over distanceThreshold (deprecated)
  const similarityThreshold = options?.similarityThreshold;
  const distanceThreshold =
    similarityThreshold !== undefined
      ? (1 / similarityThreshold) - 1            // L2-specific derivation
      : options?.distanceThreshold ?? Infinity;

  try {
    let sql: string;
    const params: unknown[] = [embeddingBuffer, limit];

    if (options?.entityType) {
      // Type filter requires a CTE wrapper because vec0 metadata columns don't yet
      // include `type` (deferred to v2). Over-fetch by 2× to cover post-filter drops.
      sql = `
        WITH knn AS (
          SELECT v.entity_id AS id, v.distance
          FROM vec_entities v
          WHERE v.embedding MATCH ? AND k = ? AND v.is_current = 1
        )
        SELECT knn.id, knn.distance
        FROM knn JOIN entities e ON e.id = knn.id
        WHERE e.type = ?
      `;
      params[1] = limit * 2; // over-fetch
      params.push(options.entityType);
    } else {
      sql = `
        SELECT v.entity_id AS id, v.distance
        FROM vec_entities v
        WHERE v.embedding MATCH ? AND k = ? AND v.is_current = 1
      `;
    }

    if (distanceThreshold < Infinity) {
      sql = sql.includes('CTE') || sql.includes('WITH')
        ? sql.replace(/ORDER BY/, 'AND knn.distance < ? ORDER BY')
        : sql + ' AND v.distance < ?';
      params.push(distanceThreshold);
    }

    sql += ' ORDER BY distance ASC';
    if (options?.entityType) sql += ` LIMIT ${limit}`;

    const rows = (await this.db.query(sql, params)) as Array<{
      id: string;
      distance: number;
    }>;

    this.updateSearchMetrics(performance.now() - startTime);
    trackSearchOperation('vector_knn', rows.length, performance.now() - startTime);

    return rows.map((row) => ({
      id: row.id,
      similarity: 1 / (1 + row.distance), // L2 → [0, 1]
      distance: row.distance,             // @deprecated; emitted for back-compat one release
    }));
  } catch (error) {
    logger.error('Vector KNN failed', error as Error);
    throw error;
  }
}
```

Also: extend `healthCheck()` to probe `vec_entities`. Annotate `indexEmbedding` / `batchIndex` / `deleteIndex` / `batchDelete` / `rebuildIndex` / `isIndexed` / `getIndexedCount` as `@deprecated` JSDoc and remove the `this.metrics.totalIndexed++` line. Update file-header docblock.

### Task 6 — Test suite

Beyond the trigger sync tests (§4 file plan):
- **VACUUM safety**: run `VACUUM` mid-test; assert KNN still returns correct entity IDs (guards against the original-plan-blocker the schema fix prevents).
- **Encrypted DB roundtrip**: open encrypted, run migration, close, reopen — assert parity holds.
- **Soft-delete invariant**: assert no soft-deleted entity ever appears in `searchSimilar` results across all callers.
- **Contract preservation**: assert `{ id, similarity }` shape on every call site (`SemanticSearchService`, `DuplicateSearchService`, `EmbeddingHealthCheck`).
- **Trigger overhead bench**: insert 1000 entities with embeddings end-to-end (i.e. through `EntityEmbeddingService.handleEntityCreated` and `storeEmbeddingBuffer`); measure end-to-end latency before/after; abort if >5% regression.

### Task 7 — Benchmark + acceptance

- Seed 10K synthetic entities with random 384-dim L2-normalised vectors.
- 100 queries: 80 drawn from random rows (warm cache scenarios), 20 with random query vectors (cold).
- Restart DB connection between cohorts to invalidate the LRU statement cache.
- Report p50 / p95 / p99 across all 100 queries.
- **Assert p95 ≤ 5ms AND p99 ≤ 15ms.**
- **Assert Jaccard overlap ≥ 0.9** between native-KNN results and brute-force baseline for the same query. Keep the brute-force path behind a `--legacy-vec` flag for the benchmark phase only.

### Task 8 — Documentation

- **Substantially rewrite** `docs/04-specification/04-vector-architecture.md`. The doc is 617 lines, most about the BLOB-only path. Split into "Storage" (BLOB, unchanged canonical write target) + "Query path" (vec0 native KNN, new). Update §9.1 ("Brute force search for similarity OK for <100k entities" → false), §3.1 ("Cosine Similarity Computation in TypeScript" → reference the SQL path instead), §10 implementation checklist.
- Update `CLAUDE.md` "AI/LLM (Local-First)" section to note native KNN via `vec_entities`.
- Add a one-line entry to `docs/architecture-decisions/README.md` (or equivalent ADR index) referencing ADR-012.

---

## 6. Acceptance Criteria (revised)

1. `npm run typecheck` passes
2. `npm run lint -- --max-warnings=0` passes
3. ADR-012 drafted, reviewed, and merged in this PR
4. New integration tests for trigger behaviour pass (all soft-delete / undelete / hard-delete / embedding-clear cases)
5. **VACUUM safety test** passes: `VACUUM` mid-test does not corrupt KNN results
6. **Encrypted-DB roundtrip test** passes: migration applies cleanly under `DATABASE_ENCRYPTION=true`; parity holds
7. **Soft-delete invariant test** passes: no soft-deleted entity appears in `searchSimilar` results from any caller
8. Migration is idempotent: running it twice produces the same end state; defensive `DELETE FROM vec_entities` triggered cleanly on second run
9. Validator returns the correct discriminated status for all five cases (`ready`, `pending-backfill`, `dimension-mismatch`, `extension-unavailable`, `table-missing`)
10. **Benchmark p95 ≤ 5ms AND p99 ≤ 15ms** on the 10K-entity seeded DB
11. **Result-set Jaccard overlap ≥ 0.9** vs. brute-force baseline (proves correctness, not just speed)
12. **Trigger overhead ≤ 5%** on the embedding-write hot path (1000-entity bulk import bench)
13. **PR #466 hybrid-search backward compat**: pin top-10 result IDs for representative queries on the seeded test KG; assert post-change set equality with pre-change baseline. If they differ, document the rebaseline reason in the PR description.
14. **Architecture test passes**: no direct `INSERT/UPDATE/DELETE` on `vec_entities` outside the trigger path in `src/`
15. **Production telemetry** emits `vector_search_duration_ms` histogram with `path` label
16. `npm test` full suite passes; no regression in any caller of `searchSimilar`

---

## 7. Risks & Open Questions (revised)

> Risks were 5 in the original draft; revised to 13 to incorporate findings from all three reviews. Open questions were 3; revised to 9.

| Risk | Likelihood | Severity | Mitigation |
|---|---|---|---|
| rowid renumbering on VACUUM corrupts vec_entities → entities mapping | Eliminated by schema fix | (was BLOCKER) | Key on `entity_id TEXT` metadata column, not rowid. VACUUM safety test in §6 #5. |
| Soft-deleted rows starve KNN top-k → empty result sets when many near-query rows are deleted | Eliminated by schema fix | (was HIGH) | `is_current` as a vec0 metadata column; KNN pre-filters in the scan. Test in §6 #7. |
| L2 → cosine metric switch silently shifts dedupe scoring (0.85 threshold matches different pairs) | Eliminated by §3.10 decision | (was BLOCKER) | Stay on L2; preserve `1/(1+distance)` formula. Revisit cosine as a follow-up after interface revision (§7 open Q7.B). |
| `SqliteVecRepository` is dead code today → perf claims unmeasurable | Activated by §3.7 wiring | (was BLOCKER) | Composition-root wiring lands in this PR, gated behind `ai.vector_search.enabled` flag for existing users. |
| Activating the repo flips `EntityEmbeddingService.isAvailable()` → triggers `EmbeddingBackfillService.backfillAll()` for existing users | High | High | Settings flag gates activation; release notes call out the embedding backfill explicitly; UI shows progress |
| Migration backfill blocks main thread on large existing DBs (100K+ entities) | Eliminated by §3.4 | (was Medium) | Backfill moved out of migration into post-init `VecIndexBackfillService` |
| `IVectorRepository` contract leak — sqlite-vec semantics (L2 distance scalar) shape consumer code | Eliminated by §3.6 | (was Medium) | Interface revision exposes `similarity` only; `distance` `@deprecated` |
| Triggers add measurable overhead to bulk-import embedding writes | Medium | Medium | Length-guard short-circuits malformed BLOBs. Trigger bench in §6 #12; abort if >5% regression |
| Embedding-length drift (corrupt BLOB, model swap mid-flight) crashes the trigger and blocks parent UPDATE | Low | High | `LENGTH(new.embedding) = 1536` guard in all triggers (silent skip + warn log); dimension-drift check in migration |
| Dimension change (model upgrade) requires full re-index | Known cost | Known | Validator returns `dimension-mismatch` status; UI surfaces actionable message; backfill regenerates after model swap |
| Encrypted-DB export (`exportToPlaintext`) produces empty `vec_entities` on target | Eliminated by §3.11 fix | (was HIGH) | `repopulateVecEntities` helper called after `copyVirtualTables`; integration test |
| PR #466 hybrid-search re-ranks because vector arm scalar changes meaning | Low | Low (with L2 decision) | Top-10 result set pinning in §6 #13; rebaseline only with documented justification |
| sqlite-vec 0.1.7-alpha.2 + WAL + SQLCipher interaction unvalidated | Low | Medium | Encrypted-DB roundtrip test in §6 #6 |
| Plugins with raw `db` capability gain a more powerful (vec0 MATCH) query primitive without explicit plugin-capability review | Low | Low | Acknowledged in ADR-012; defer scoped vector capability to a follow-up ADR if a plugin actually uses it |
| Documentation drift: `04-vector-architecture.md` becomes substantially inaccurate | Eliminated by §5 Task 8 | (was Low) | Substantial rewrite in this PR, not a follow-up |

### Open questions

**A. Should `RepositoryManager` wiring be gated behind a settings flag for existing users?**
Recommendation: **yes** — `ai.vector_search.enabled`, default `false` for existing users (opt-in via Settings), default `true` for fresh installs. Avoids surprising existing users with a long embedding backfill. Provides a kill switch if the new path regresses. Retire the flag in v2 after one release of stable production data.

**B. Should we switch to cosine in a follow-up PR?**
Recommendation: **defer**. Cosine is mathematically correct for unit vectors but introduces a silent semantic shift in dedupe scoring. Land L2 + interface revision first; switch to cosine in a follow-up PR that bundles (a) rebaseline of dedupe thresholds, (b) updated similarity formula `similarity = 1 - distance/2`, (c) explicit acceptance test that the new ranking is acceptable.

**C. Should `entities` gain an `INTEGER PRIMARY KEY AUTOINCREMENT` column?**
Recommendation: **defer to a separate epic**. Cleaner long-term but a deep schema change. Current `entity_id TEXT` metadata-column approach is correct and sufficient for v1. File a tracking issue.

**D. Should we run `PRAGMA auto_vacuum = INCREMENTAL` before creating `vec_entities`?**
Recommendation: **defer to a precursor migration**. Community recommends it for vec0 to release pages on deletion. Requires a one-time `VACUUM` to activate the mode, so should be a separate migration (`20260519000000-enable-incremental-autovacuum.ts`) landing before this one. Out of scope for this PR; track as a precursor.

**E. Should `BLOB` mirror on `entities` be removed?**
Recommendation: **defer to a follow-up with explicit deadline** ("remove in v0.10.0"). Track as ADR-012 compatibility-layer exit condition. Storage doubling is real at 100K+ entities (~300 MB); commit to a sunset date to prevent it from becoming permanent.

**F. Should we adopt vectorlite (HNSW) instead?**
Recommendation: **no for v1**. Revisit when entity counts exceed 100K in real user data. Current sqlite-vec native KNN is the smaller, more localized change.

**G. Should the open-time validator surface mismatch errors to the UI?**
Recommendation: **yes** — `dimension-mismatch` should produce a non-modal banner with a "Rebuild vector index" action. Without UI exposure, users see "semantic search is degraded" with no actionable path.

**H. Should `type` become a vec0 metadata column in v1?**
Recommendation: **no for v1, evaluate in v2**. Ships with post-JOIN type filtering. If telemetry shows type-filtered semantic search dominates queries, add `type TEXT` as a second metadata column in v2.

**I. Should we hard-evict soft-deleted rows from `vec_entities`?**
Already addressed by §3.3: yes, on `is_current = 0` transition. The original draft kept them; the revised plan removes them.

---

## 8. Rollout

- **Pre-merge**: ADR-012 reviewed and approved; interface revision (Task 1) landed in a prior PR if possible (Architect recommendation); benchmark + Jaccard tests green on CI
- **In-PR**: settings flag default `false` for existing users; release notes call out the embedding backfill behaviour change
- **Post-merge**:
  - First launch after upgrade for existing users with the flag toggled on: small fast-path backfill in migration (if eligible count ≤ 5000) OR async `VecIndexBackfillService` (chunked, progress UI)
  - Telemetry monitors `vector_search_duration_ms` histogram split by `path` label — ensures we can detect regressions in the wild, not just on benchmarks
  - One-release deprecation window for `VectorSearchResult.distance` and `VectorSearchOptions.distanceThreshold`; remove in next major

---

## 9. References

- Polaris database design: <https://github.com/girard-g/polaris/blob/main/docs/database.md>
- sqlite-vec docs: <https://github.com/asg017/sqlite-vec>
- Current PersonalFLOW vector layer: `src/repositories/vector/SqliteVecRepository.ts`, `src/main/db/helpers/vector-extension-loader.ts`
- Vector architecture doc to update: `docs/04-specification/04-vector-architecture.md`
- Existing FTS5 trigger pattern (reference): `src/services/kg/search/FullTextSearchService.ts:200-240`
