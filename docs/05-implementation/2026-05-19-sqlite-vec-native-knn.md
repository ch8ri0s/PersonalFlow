# sqlite-vec Native KNN — Implementation Plan

> Implementation plan for replacing the current brute-force `vec_distance_l2(...) FROM entities` query path with a dedicated `vec0` virtual table for native KNN. The sqlite-vec extension is already loaded; this proposal completes the integration. Pattern adapted from [girard-g/polaris](https://github.com/girard-g/polaris) (`docs/database.md`).

| Field | Value |
|---|---|
| **Date** | 2026-05-19 |
| **Status** | Proposed |
| **Owner** | _unassigned_ |
| **Reviewers** | personalflow-backend, database-optimizer, architect-review |
| **Effort** | ~3–4 days (1 engineer) |
| **Depends on** | none (extension already loaded by `vector-extension-loader.ts`) |
| **Related** | `docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md` (independent, composes well) |
| **Risk** | Medium — touches write path for embeddings; requires backfill |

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

- Removing the BLOB column from `entities` (keep for now; revisit in a later cleanup story)
- Switching to a different vector backend (vectorlite, LanceDB) — that's a separate decision documented in `IVectorRepository` interface comments
- Adding HNSW indexing (sqlite-vec doesn't expose it yet; brute-force inside `vec0` is still meaningfully faster than the table scan because it skips JS↔SQL round-trips and operates on a packed vector store)

---

## 3. Design

### 3.1 Schema

New virtual table, dimension parameterised:

```sql
CREATE VIRTUAL TABLE IF NOT EXISTS vec_entities USING vec0(
  embedding float[384] distance_metric=cosine
);
```

- `384` matches the current `Xenova/all-MiniLM-L6-v2` model — dimension is read from the `metadata` table (or a new constant) and substituted at creation time, mirroring Polaris's pattern
- `distance_metric=cosine` — embeddings are already L2-normalised (assert in test), so cosine == dot product. If they aren't, the migration adds a normalisation pass before insert
- `rowid` of `vec_entities` is linked to `entities.rowid` so we can JOIN cheaply

### 3.2 Read path

Replace the brute-force query with:

```sql
SELECT
  e.id,
  v.distance
FROM vec_entities v
JOIN entities e ON e.rowid = v.rowid
WHERE v.embedding MATCH ? AND k = ?
  AND e.is_current = 1
  [+ optional type filter]
ORDER BY v.distance;
```

The `MATCH` + `k` clause is sqlite-vec's native KNN entry point. The `JOIN entities` filters out soft-deleted rows post-KNN. Type filtering remains a post-filter — for cardinality reasons (most queries are unfiltered), this is acceptable.

Threshold filtering becomes a post-filter on `v.distance`. This matches Polaris's pattern.

### 3.3 Write path

Three operations need to keep `vec_entities` in sync with `entities.embedding`:

| Trigger | Action |
|---|---|
| Entity insert with embedding | `INSERT INTO vec_entities(rowid, embedding) VALUES (?, ?)` |
| Entity update of embedding | `INSERT OR REPLACE INTO vec_entities(rowid, embedding) VALUES (?, ?)` |
| Entity update setting `is_current = 0` | Leave row in `vec_entities`; rely on JOIN filter (cheap, avoids re-insert churn on undelete within the soft-delete window) |
| Entity hard-delete (rare; CASCADE from migrations) | `DELETE FROM vec_entities WHERE rowid = ?` |
| Embedding cleared (set to NULL) | `DELETE FROM vec_entities WHERE rowid = ?` |

Implementation: **SQL triggers** for atomic sync, mirroring how `entities_fts` is kept in sync today (see `src/services/kg/search/FullTextSearchService.ts` triggers).

```sql
CREATE TRIGGER IF NOT EXISTS vec_entities_insert
AFTER INSERT ON entities
WHEN new.embedding IS NOT NULL
BEGIN
  INSERT INTO vec_entities(rowid, embedding) VALUES (new.rowid, new.embedding);
END;

CREATE TRIGGER IF NOT EXISTS vec_entities_update
AFTER UPDATE OF embedding ON entities
BEGIN
  DELETE FROM vec_entities WHERE rowid = old.rowid;
  INSERT INTO vec_entities(rowid, embedding)
    SELECT new.rowid, new.embedding WHERE new.embedding IS NOT NULL;
END;

CREATE TRIGGER IF NOT EXISTS vec_entities_delete
AFTER DELETE ON entities
BEGIN
  DELETE FROM vec_entities WHERE rowid = old.rowid;
END;
```

These triggers fire on **every** insert/update/delete of `entities`. Their cost is negligible for non-embedding writes (the `WHEN new.embedding IS NOT NULL` guard short-circuits, and the `UPDATE OF embedding` form only fires when the column changes).

### 3.4 Migration & backfill

A new migration `src/database/migrations/20260520000000-create-vec-entities-table.ts` performs:

1. `CREATE VIRTUAL TABLE vec_entities` (idempotent)
2. Backfill existing rows: `INSERT INTO vec_entities(rowid, embedding) SELECT rowid, embedding FROM entities WHERE embedding IS NOT NULL AND is_current = 1`
3. Create the three triggers above (idempotent via `CREATE TRIGGER IF NOT EXISTS`)
4. Validate count parity: `SELECT COUNT(*) FROM vec_entities` must equal the count from the source query; abort migration with rollback otherwise

The down migration drops triggers + virtual table only (preserves `entities.embedding`).

### 3.5 Dimension validation

Polaris validates `embedding_dim` on every DB open. Adopt the same pattern: on app start, read `embedding_dimensions` from `metadata` (or sample one entity), and assert it matches the virtual table's declared dimension. Mismatch → fail loud with a migration suggestion, not silent corruption.

This builds on the existing `embedding_dimensions` column added by migration `20260508120000-add-embedding-metadata-columns.ts`.

---

## 4. File Plan

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `src/database/migrations/20260520000000-create-vec-entities-table.ts` | Create virtual table, triggers, backfill, parity check |
| **NEW** | `src/main/db/helpers/vec-table-validator.ts` | Open-time check that `vec_entities` exists with the expected dimension |
| **NEW** | `tests/unit/repositories/vector/SqliteVecRepository.native.test.ts` | New KNN path tests (correct distance ordering, type filter, threshold) |
| **NEW** | `tests/integration/database/vec-entities-sync.integration.test.ts` | Trigger behaviour: insert/update/delete propagation, soft-delete still excludes |
| **NEW** | `tests/integration/performance/vec-knn-benchmark.test.ts` | Benchmark: 10K-entity seeded DB, p95 latency comparison vs. baseline |
| **MODIFY** | `src/repositories/vector/SqliteVecRepository.ts` | Rewrite `searchSimilar` to JOIN `vec_entities` via `MATCH`/`k`. `indexEmbedding`/`batchIndex` remain no-ops (triggers handle sync) |
| **MODIFY** | `src/main/db/MainDatabaseService.ts` | After extension load, call the validator to fail fast on dimension mismatch |
| **MODIFY** | `src/main/db/helpers/vector-extension-loader.ts` | Return a richer status object (loaded + supported dim) so callers can decide on fallback |
| **MODIFY** | `docs/04-specification/04-vector-architecture.md` | Update the "BLOB direct in entities" section to describe the dual-storage model (BLOB mirror + vec0 virtual table) |

Total: 5 new files, 4 modifications, 1 migration. No new npm dependencies (sqlite-vec already in `package.json`).

---

## 5. Task Breakdown

### Task 1 — Migration + triggers (TDD)

- Write `tests/integration/database/vec-entities-sync.integration.test.ts` **first**. Cover:
  - Insert entity with embedding → row appears in `vec_entities`
  - Insert entity without embedding → no row in `vec_entities`
  - Update entity embedding → row replaced (assert distance changed)
  - Soft delete (`is_current = 0`) → row stays in `vec_entities`, but JOIN-with-filter query excludes it
  - Hard delete → row removed from `vec_entities`
  - Setting `embedding = NULL` → row removed from `vec_entities`
- Write migration `20260520000000-create-vec-entities-table.ts`. Make it idempotent and self-validating (parity check at end). Mirror the patterns in `20251104000000-add-embedding-status.ts` for migration style.
- Run `npm run migration:up` on a seeded dev DB; check `vec_entities` count == `entities WHERE embedding IS NOT NULL AND is_current = 1` count.

### Task 2 — Open-time validator

- Create `vec-table-validator.ts`. On DB open: query `metadata.embedding_dimensions`; query `PRAGMA table_xinfo(vec_entities)` to extract declared dimension; assert equality.
- On mismatch, throw with actionable message ("Detected embedding model change. Run `npm run migration:up` and let the backfill recompute embeddings.").
- Wire into `MainDatabaseService` after the extension loader returns success.

### Task 3 — Rewrite `searchSimilar`

```typescript
async searchSimilar(
  embedding: Float32Array,
  options?: VectorSearchOptions
): Promise<VectorSearchResult[]> {
  const startTime = performance.now();
  const limit = options?.limit ?? 20;
  const threshold = options?.distanceThreshold ?? Infinity;
  const embeddingBuffer = Buffer.from(embedding.buffer);

  let sql = `
    SELECT e.id, v.distance
    FROM vec_entities v
    JOIN entities e ON e.rowid = v.rowid
    WHERE v.embedding MATCH ? AND k = ?
      AND e.is_current = 1
  `;
  const params: any[] = [embeddingBuffer, limit];

  if (options?.entityType) {
    sql += ` AND e.type = ?`;
    params.push(options.entityType);
  }
  if (threshold < Infinity) {
    sql += ` AND v.distance < ?`;
    params.push(threshold);
  }
  sql += ` ORDER BY v.distance ASC`;

  const rows = await this.db.query(sql, params) as Array<{ id: string; distance: number }>;
  this.updateSearchMetrics(performance.now() - startTime);
  return rows.map((row) => ({
    id: row.id,
    distance: row.distance,
    similarity: 1 / (1 + row.distance),
  }));
}
```

Notes:
- `MATCH ? AND k = ?` is the canonical sqlite-vec KNN syntax
- `indexEmbedding` and `batchIndex` become true no-ops (the trigger does the work); keep them on the interface for callers that already invoke them
- Update the file header docblock to reflect the change (drop the "brute-force O(n)" line, add native KNN note)

### Task 4 — Benchmark + acceptance test

- Seed 10K synthetic entities with random 384-dim normalised vectors
- Run 100 queries; record p50 and p95
- Assert p95 ≤ **5 ms** (target — sqlite-vec native KNN on 10K rows; if the actual number is higher, document and tune `k`)
- Compare against a baseline snapshot from the current brute-force path (keep both implementations behind a temporary feature flag during the benchmarking phase only)

### Task 5 — Doc updates

- Refresh `04-vector-architecture.md` with the dual-storage model diagram
- Add a one-liner to `CLAUDE.md` under "AI/LLM (Local-First)" noting native KNN via `vec_entities`

---

## 6. Acceptance Criteria

1. `npm run typecheck` passes
2. `npm run lint -- --max-warnings=0` passes
3. New integration tests for trigger behaviour pass
4. Benchmark test demonstrates p95 latency improvement of ≥3× on a 10K-entity DB compared to a frozen baseline of the brute-force path
5. Migration is idempotent: running it twice produces the same end state, parity check passes both times
6. Open-time validator raises a clear error on dimension mismatch (assert by manually rewriting `metadata.embedding_dimensions` in a test DB)
7. `npm test` full suite passes (no regression in any service using `searchSimilar`)
8. Semantic search and duplicate detection callers see identical result sets (within float tolerance) compared to the pre-change baseline on a seeded test KG

---

## 7. Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| sqlite-vec virtual table not supported on a user's OS/arch combo | Low (extension already loads on Win/Mac/Linux × x64/arm64) | Validator returns a degraded mode; `SqliteVecRepository` falls back to brute-force code path (keep it accessible via internal flag for one release) |
| Migration backfill on a large existing DB (>50K entities) hangs or balloons memory | Medium | Batch the backfill in chunks of 1000; show progress logs (mirror the pattern in `EmbeddingBackfillService`) |
| Triggers add measurable overhead to entity writes | Low | `WHEN new.embedding IS NOT NULL` short-circuits non-embedding inserts. Benchmark write throughput before/after; abort if >5% regression |
| Soft-delete strategy means `vec_entities` accumulates rows for deleted entities | Low | Periodic vacuum sweep job (out of scope for v1; raise as follow-up). For users at 100K+ deleted-but-not-purged rows, the JOIN filter still keeps queries correct, just slightly less efficient |
| Dimension change (e.g. moving to 512-dim nomic) requires full re-index | Known cost | Captured in the validator's error message; backfill becomes part of any embedding-model migration |

### Open questions

1. **Should `BLOB` mirror on `entities` be removed?** Recommendation: keep for v1 (used by `EntityRepository.updateEmbeddingFull`, schema inspectors, and as a debugging hatch). Plan removal as a follow-up after one release of co-existence.
2. **Should we adopt vectorlite instead?** vectorlite supports HNSW (true sub-linear search). Current sqlite-vec is brute-force inside `vec0`, but still 5–10× faster than the table scan due to packed storage. Recommendation: ship sqlite-vec native KNN now; revisit vectorlite when entity counts exceed 100K in real user data.
3. **Should `is_current = 0` rows be evicted from `vec_entities`?** Recommendation: no — soft-delete is reversible within 10–30s, and re-inserting on undelete is more expensive than the JOIN filter. Reconsider if benchmarks show JOIN filter cost dominates.

---

## 8. Rollout

- Land migration + writes + reads in a **single PR** to avoid an intermediate state where the virtual table exists but isn't queried (which would mean wasted DB size with no benefit)
- Run the migration locally on a snapshot of the dev DB before merging — verify backfill parity
- Tag the release with a note for users with large existing graphs ("First launch after upgrade will rebuild the vector index in the background")

---

## 9. References

- Polaris database design: <https://github.com/girard-g/polaris/blob/main/docs/database.md>
- sqlite-vec docs: <https://github.com/asg017/sqlite-vec>
- Current PersonalFLOW vector layer: `src/repositories/vector/SqliteVecRepository.ts`, `src/main/db/helpers/vector-extension-loader.ts`
- Vector architecture doc to update: `docs/04-specification/04-vector-architecture.md`
- Existing FTS5 trigger pattern (reference): `src/services/kg/search/FullTextSearchService.ts:200-240`
