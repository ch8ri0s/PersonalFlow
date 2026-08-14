# Contract sketch — sqlite-vec Native KNN

> Lightweight contract draft for beat 2. In-process boundary; promote to
> `specs/` if this surface becomes cross-process or plugin-visible.
>
> **Tribe:** PersonalFlow (Personal CRM / Local-first Desktop)
> **Slice:** `docs/05-implementation/2026-05-27-sqlite-vec-knn/`
> **Date:** 2026-05-27 | **Pair:** Olivier Schaer + `personalflow-backend` agent

---

## Part A — Read contract (settled)

### A1. Boundary

`SqliteVecRepository` ↔ consumers: `SemanticSearchService`,
`DuplicateSearchService`, `EmbeddingHealthCheck`.

### A2. Direction

In-process, synchronous (better-sqlite3). Callers invoke
`searchSimilar(embedding, options?)` and receive results before returning.

### A3. The shape

#### Request

```typescript
interface VectorSearchOptions {
  limit?: number;              // default 20
  entityType?: EntityType;     // KNN-time filter via vec0 metadata column
  similarityThreshold?: number; // preferred — inclusive lower bound in [0, 1]
  /** @deprecated Use similarityThreshold. */
  distanceThreshold?: number;
}

// Caller always passes a Float32Array: 384 floats, L2-normalised,
// packed as Buffer.from(float32Array.buffer) at the SQLite boundary.
```

#### Response — success

```typescript
interface VectorSearchResult {
  id: string;      // entity_id from vec_entities / entities.id

  /**
   * Cosine similarity in [0, 1]. Formula: 1 − distance/2
   * where distance is sqlite-vec cosine distance ∈ [0, 2]
   * (verified against v0.1.7-alpha.2 — re-verify on upgrade).
   * 1 = identical, 0 = maximally dissimilar.
   */
  similarity: number;

  /**
   * @deprecated Implementation-specific scalar (cosine distance ∈ [0, 2]).
   * Available for one release for backward compat.
   * Do not derive thresholds from this value — use similarity.
   */
  distance?: number;
}
```

#### Response — error

`searchSimilar` throws (never returns a partial result object):

```typescript
type VectorSearchError =
  | { code: 'EXTENSION_UNAVAILABLE'; message: string }
  | { code: 'TABLE_MISSING'; message: string }
  | { code: 'DIMENSION_MISMATCH'; expected: number; actual: number }
  | { code: 'KNN_QUERY_FAILED'; cause: Error };
```

Callers (`SemanticSearchService`, `DuplicateSearchService`) are expected to
catch and fall through to their existing FTS fallback path.

### A4. Idempotency

Read-only. Not applicable.

### A5. Audit

KNN queries are not state-changing. No observation row written.
Soft-delete invariant (entities with `is_current = 0` never appear) is
enforced by the `is_current = 1` filter inside the KNN scan — not by the
caller.

**Migration schema constraint (verified in beat 3):** `is_current` must be
declared as a plain metadata column — **not** an auxiliary column (`+` prefix).
In sqlite-vec v0.1.x, auxiliary (`+`) columns cannot be used as KNN-time WHERE
filters; plain metadata columns support `AND is_current = 1` inside the MATCH
clause. Also: better-sqlite3 binds JS numbers as REAL; `BigInt(0)`/`BigInt(1)`
must be used when writing to the `is_current` column from Node.js code.

Migration DDL:
```sql
CREATE VIRTUAL TABLE vec_entities USING vec0(
  entity_id TEXT PRIMARY KEY,
  embedding FLOAT[384],
  is_current INTEGER        -- plain column (no + prefix): filterable in KNN WHERE
);
```
`→ fact: integration test vec-entities-sync.integration.test.ts (Layer 1, S13)`

### A6. Performance budget

- KNN query: **p95 ≤ 5 ms**, p99 ≤ 15 ms on 10K-entity seeded DB.
- Type-filtered query (CTE path): same p95 ≤ 5 ms / p99 ≤ 15 ms budget.
- Measured at the `searchSimilar` call site, Node.js `performance.now()`.
- Jaccard overlap ≥ 0.9 vs. brute-force baseline on same query vectors.

### A7. Backward compatibility

| Field / option         | Status      | Removal target  |
| ---------------------- | ----------- | --------------- |
| `distance` (result)    | `@deprecated` | Next major release |
| `distanceThreshold` (option) | `@deprecated` | Next major release |
| `similarityThreshold`  | canonical   | —               |
| `similarity`           | canonical   | —               |

### A8. Privacy

`searchSimilar` emits only operation metadata to logs (entity count, duration
ms, path label `vec_entities | brute_force_fallback`). No raw embedding bytes
and no entity IDs appear in application log output.
`→ fact: log scanner test`

---

## Part B — Write contract _(settled 2026-05-28)_

### B1. Boundary

`EntityEmbeddingRepository` ↔ `vec_entities`.
(`EntityEmbeddingRepository` is the existing Phase 2.7 sub-repo inside
`EntityRepositoryFacade` — 208 LOC, already owns all embedding write methods.)

### B2. Decision — Option A via `EntityEmbeddingRepository`

**Confirmed: Option A.** Write methods land in the existing
`src/repositories/entity/EntityEmbeddingRepository.ts` sub-repo, forwarded
by `EntityRepositoryFacade` exactly as the current `updateEmbedding*` methods
are. Option B (new `IEmbeddingRepository` interface) was rejected as premature
abstraction: 4 call sites, all already centralized through the sub-repo, no
`RepositoryManager` rewiring needed.

**Rationale (from pair review against actual codebase):**
- `EntityEmbeddingRepository` is the Phase 2.7 precedent for this domain.
- 4 call sites write embeddings today, all via `entityRepository.updateEmbedding*`.
- `SqliteVecRepository` write stubs are documented no-ops (`L114-140`); read stays there.
- Zero new `RepositoryManager` slots; zero new interfaces; zero new service rewiring.

**Confirmed method signatures:**

```typescript
// src/repositories/entity/EntityEmbeddingRepository.ts

/** Upsert entity embedding into vec_entities. Replaces entities.embedding BLOB write. */
upsertEmbedding(
  entityId: string,
  embedding: Float32Array,   // 384 dims, L2-normalised
  isActive?: boolean,        // mirrors entities.is_current; default true
): boolean;

/** Atomic batch variant for backfill and reindex paths. Returns row count written. */
batchUpsertEmbeddings(
  updates: Array<{ entityId: string; embedding: Float32Array; isActive?: boolean }>,
): Promise<number>;

/** Combined vector + metadata upsert. Metadata columns stay on entities; vector moves to vec_entities. */
upsertEmbeddingFull(
  entityId: string,
  data: {
    embedding: Float32Array;
    embeddingModel: string;
    embeddingVersion: string;
    embeddingDimensions: number;
    isActive?: boolean;
  },
): boolean;

/** Remove entity row from vec_entities on hard-delete or explicit eviction. */
deleteEmbedding(entityId: string): boolean;
```

`→ fact: unit test — each method produces correct vec_entities row count`
`→ fact: property test — upsertEmbedding idempotent (double-call = single row)`

### B3. Write idempotency invariant

Regardless of which option is chosen, every embedding write must be
idempotent:

```sql
DELETE FROM vec_entities WHERE entity_id = ?;
INSERT INTO vec_entities(entity_id, is_current, embedding)
  VALUES (?, ?, ?)
  WHERE LENGTH(?) = 1536;  -- length guard, silent skip on mismatch
```

### B3b. Write discipline

No direct `INSERT`, `UPDATE`, or `DELETE` on `vec_entities` exists in `src/`
outside the canonical write path established by the confirmed option (A or B).
`→ fact: architecture test (vec-entities-write-discipline.test.ts)`

### B4. Cosine dedupe threshold — resolved

`DuplicateSearchService.findVectorDuplicates` currently uses a **0.7
similarity threshold tuned against L2 distance** (`src/services/kg/search/DuplicateSearchService.ts:93`).
The pre-filter at line 284 converts this to a distance threshold via
`distanceThreshold = 1/threshold − 1` — an L2-specific formula that
**must also be updated** when the metric changes.

**Derivation (unit vectors — mathematically exact):**

| Step | Value |
|---|---|
| Current L2 similarity cutoff | 0.700 |
| Implied L2 distance `d_L2 = 1/0.7 − 1` | 0.4286 |
| `cos(θ) = 1 − d_L2²/2` | 0.9082 |
| `d_cos = 1 − cos(θ)` | 0.0918 |
| `similarity_cos = 1 − d_cos/2` | **0.954** |

**Resolved threshold:** `similarityThreshold: 0.954`
`→ fact: unit test — assert threshold constant equals 0.954 in updated code`

**Pre-filter contract fact:** `DuplicateSearchService` pre-filter must replace
`distanceThreshold = 1/threshold − 1` with `distanceThreshold = 2·(1 − threshold)`
when the repository switches to cosine distance.
`→ fact: unit test — assert pre-filter emits distanceThreshold = 0.092 for threshold 0.954`

**Validation note:** geometric equivalence is exact for L2-normalised unit
vectors; a single confirmation pass on the existing duplicate-detection fixture
is recommended to verify recall/precision envelope is preserved (the math
guarantees geometric equivalence, not that the original 0.7 was optimal).

---

## Part C — Validator contract (settled)

### C1. Boundary

`vec-table-validator` ↔ `MainDatabaseService.initialize()`.

### C2. Shape

```typescript
type VecTableStatus =
  | { status: 'ready';               rowCount: number }
  | { status: 'pending-backfill';    rowCount: number; expectedRowCount: number }
  | { status: 'dimension-mismatch';  expected: number; observed: number[] }
  | { status: 'extension-unavailable' }
  | { status: 'table-missing' };
```

Never throws. Called after `runMigrations`, before `RepositoryManager.initialize()`.

### C3. Composition-root decision table

| Validator status        | `vectorRepository` | `VecIndexBackfillService` |
| ----------------------- | -------------------|--------------------------|
| `ready`                 | instantiated ✓     | not started              |
| `pending-backfill`      | instantiated ✓     | started (async, chunked) |
| `dimension-mismatch`    | null               | not started; banner shown|
| `extension-unavailable` | null               | not started              |
| `table-missing`         | null               | not started              |

> Per the **service-availability no-go** from the Frame: `vectorRepository`
> must be non-null (i.e. `ready` or `pending-backfill`) from first launch
> after migration, with no feature flag gate.

### C4. Accessibility

The dimension-mismatch error banner renders with `role="alert"` and is
keyboard-dismissible (Escape or a focusable dismiss button).
`→ fact: manual review gate before merge; Playwright smoke test follow-up`

---

## Open questions for beat 2

~~1. **Write path shape (B2):** resolved — Option A via `EntityEmbeddingRepository` (see §B2 above).~~

~~2. **Cosine dedupe threshold (B4):** resolved — `0.954` (see §B4 above).~~

_All beat-2 open questions resolved. Contract is beat-3-ready._

## Drift findings (pair review — 2026-05-27)

Three axes of drift were found in `IVectorRepository.ts` that must all be fixed
in the same PR as the metric switch:

### D1 — Field role inversion (structural, lines 11–15)

Current shape has `distance: number` as canonical and `similarity?: number` as
optional. The contract requires the opposite:

```typescript
// Current (wrong)
distance: number;    // canonical
similarity?: number; // optional

// Required (§A3)
similarity: number;  // canonical, formula: 1 − distance/2
distance?: number;   // @deprecated, one release
```

`→ fact: contract diff check` _(same-commit spec + code update)_

### D2 — Missing canonical option (structural, lines 20–32)

`VectorSearchOptions` has `distanceThreshold` but not `similarityThreshold`.
The contract requires `similarityThreshold` as the canonical option:

```typescript
// Missing (§A3)
similarityThreshold?: number; // preferred — inclusive lower bound in [0, 1]
// Already present but needs @deprecated tag
/** @deprecated Use similarityThreshold. */
distanceThreshold?: number;
```

`→ fact: contract diff check` _(same-commit spec + code update)_

### D3 — Write methods belong in EntityEmbeddingRepository (structural, §B2)

`IVectorRepository` currently declares `indexEmbedding`, `batchIndex`,
`deleteIndex`, `batchDelete`, `rebuildIndex`. Per §B2 (Option A confirmed),
these move to `EntityEmbeddingRepository.ts`. `IVectorRepository` becomes
read-only. Callers reaching these via `IVectorRepository` need re-routing.

`→ fact: contract diff check + architecture test (vec-entities-write-discipline.test.ts)`

### D4 — Doc-comment wording (cosmetic, lines 13, 24)

`distance` and `distanceThreshold` doc-comments say "L2 distance" — must read
"cosine distance ∈ [0, 2]" once D1/D2 are applied.

`→ fact: contract diff check` _(can be in same commit as D1/D2)_

---

> _Promote to `specs/vector.contract.ts` once both open questions are
> resolved and the Gherkin scenarios are green._
