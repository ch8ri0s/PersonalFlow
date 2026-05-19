# ADR-012: Vector Index as Internal Projection of Entity Embeddings

**Status:** Proposed
**Date:** 2026-05-19
**Deciders:** Architecture Team
**Related:** ADR-003 (Sync state storage), ADR-008 (Architecture Governance), `docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md`

## Context

PersonalFLOW stores 384-dimensional embeddings as BLOBs on `entities.embedding`, per `docs/04-specification/04-vector-architecture.md`. The current `SqliteVecRepository.searchSimilar` (`src/repositories/vector/SqliteVecRepository.ts:39`) executes an O(n) `vec_distance_l2` scan across all rows — brute-force search. The sqlite-vec extension is loaded but its `vec0` virtual table — the intended host of native KNN — is unused.

The accompanying implementation plan introduces a `vec_entities` `vec0` virtual table kept in sync with `entities.embedding` via SQL triggers. The architectural questions raised by that change are broader than the plan can answer in passing and deserve formal capture:

- **Where do embeddings live?** As BLOB on `entities`, or as rows in a new `vec_entities` virtual table, or both? If both, which is canonical?
- **What does `IVectorRepository` promise?** The interface comment claims to "support multiple backend implementations (sqlite-vec, vectorlite, LanceDB)" but exposes L2 distance as an interface scalar, leaking a single implementation's choice into the contract.
- **What's the migration philosophy?** Synchronous-at-startup with progress UI (precedent: encryption migration, `docs/database-encryption.md`), or background-best-effort (precedent: `EmbeddingBackfillService`)?
- **What's the relationship between `vec_entities` and the existing `entities_fts`?** Both are virtual tables maintained by triggers, but FTS5's `content=` mechanism makes the FTS table a true projection — vec0 has no equivalent.

ADR-003 set precedent for storing non-business metadata (sync state) in a dedicated table outside the Knowledge Graph 3-table model. ADR-008 requires explicit governance and exit conditions for compatibility layers. The dual-storage pattern this plan introduces is the kind of decision that must be named.

A three-agent parallel review of the implementation plan on 2026-05-19 (database-optimizer, personalflow-backend, architect-review) converged independently on the recommendation that this work requires an ADR before merge.

## Decision

PersonalFLOW adopts a **vector-index-as-projection** model with these invariants:

### 1. Canonical write target stays on `entities.embedding`

The BLOB column on `entities` remains the canonical place to write an embedding. All write paths (`EntityRepository.updateEmbedding`, `updateEmbeddingFull`, `batchUpdateEmbeddings`) target the BLOB. SQL triggers project the write into `vec_entities` automatically.

This mirrors the FTS5 relationship: `entities` is the source of truth, `entities_fts` and `vec_entities` are dependent indexes.

### 2. `vec_entities` is an index, not a surface

`vec_entities` is invisible to:
- The Knowledge Graph schema (still 3 tables — entities, relations, observations)
- The 7-service facade contract (no new service)
- The `IPluginContext` (no new capability)
- The IPC namespace (no new `kg:vec:*` channels)

It is a query-path optimization, observable only through `IVectorRepository.searchSimilar`'s latency profile.

### 3. `IVectorRepository` is metric-agnostic

The interface exposes `similarity` (in `[0, 1]`, `1` = identical) as the canonical scalar. `distance` is implementation-specific and demoted to `@deprecated`. Callers pass `similarityThreshold`, not `distanceThreshold`. This preserves the vectorlite / LanceDB substitution option declared in the interface file header.

### 4. Soft-delete invariant is enforced inside the KNN scan, not post-filter

`is_current` is a vec0 metadata column on `vec_entities`. KNN queries filter on `v.is_current = 1` inside the scan, not after. This prevents the failure mode where the closest k vectors are all soft-deleted, returning < k live results to the caller.

Triggers DELETE the `vec_entities` row when `entities.is_current` flips to 0. The user-facing invariant — *a soft-deleted entity never appears in any search result* — is enforced at the trigger boundary.

### 5. Joins use `entity_id TEXT`, not `rowid`

`entities.id` is `TEXT PRIMARY KEY`. The auto-assigned rowid is **not stable** across `VACUUM` — confirmed against SQLite docs and `asg017/sqlite-vss#34`. `vec_entities` is keyed on an `entity_id TEXT` metadata column matched against `entities.id`, not rowid.

### 6. Migration is non-blocking; backfill is a service

The migration creates the virtual table and triggers only. Backfill is performed post-init by `VecIndexBackfillService`, batched in 5000-row chunks via keyset pagination, with progress reporting. App startup remains under PersonalFLOW's UX expectation.

The migration runs a small fast-path backfill (≤ 5000 eligible rows) for instances with small graphs; larger graphs defer entirely to the post-init service.

### 7. Distance metric is L2 for v1

Embeddings are L2-normalised by the transformer pipeline (`src/services/kg/transformers/embeddings/EmbeddingService.ts:35`, `normalize: true`), so L2 and cosine are monotonically related on the unit sphere. L2 is chosen for v1 because it preserves the existing `similarity = 1 / (1 + distance)` formula and avoids a silent rebaseline of dedupe thresholds (`DuplicateSearchService.findVectorDuplicates`).

Cosine remains a future option, gated on (a) the interface revision in this ADR landing, (b) an explicit dedupe-threshold rebaseline, (c) updated similarity formula. Tracked as `2026-05-19-sqlite-vec-native-knn.md` open question 7.B.

## Compatibility Layers (per ADR-008)

| Layer | File | Owner | Exit Condition |
|---|---|---|---|
| `entities.embedding` BLOB column | `entities` table schema | This ADR | Removed when either (a) vec0 gains FTS5-style `content=` linkage so triggers are unnecessary, or (b) `IVectorRepository` is backed by an external store that obviates BLOB storage. Target removal: v0.10.0. |
| `VectorSearchResult.distance` | `src/repositories/interfaces/IVectorRepository.ts` | This ADR | Removed when no caller reads it. Deprecation period: one release after all callers migrate to `similarity`. |
| `VectorSearchOptions.distanceThreshold` | `src/repositories/interfaces/IVectorRepository.ts` | This ADR | Same as above. |

## Consequences

### Positive

- **Knowledge Graph 3-table promise preserved.** `vec_entities` is not a fourth table by any user-facing definition; it's an internal projection.
- **7-service facade pattern preserved.** Vector concerns stay in the repository layer, below the facade boundary. No new facade, no new IPC channel.
- **Future backend swap (vectorlite, LanceDB) remains feasible** via the metric-agnostic interface.
- **Native sqlite-vec KNN performance** — query cost roughly proportional to `k`, not `n`. p95 target ≤ 5ms on 10K entities.
- **Soft-delete semantics are explicit and enforced at the index layer**, harder to forget than a post-JOIN filter.

### Negative

- **Dual-storage discipline required.** A CI gate (architecture test) must prevent direct writes to `vec_entities` outside the trigger path. Without it, the dual-storage model degrades to "two sources of truth with no canonical winner."
- **Backfill on existing populated DBs is async**, so semantic search is degraded for up to a few minutes on first launch after upgrade. The FTS path is unaffected; hybrid search degrades gracefully.
- **vec0 virtual table is bounded to one dimension per declaration.** Changing the embedding model from 384-dim to 512-dim requires dropping and recreating `vec_entities`, plus regenerating embeddings. Captured in the validator's `dimension-mismatch` status.
- **`SqliteVecRepository` activation (this PR is the first time the repo is wired into `RepositoryManager`) triggers `EmbeddingBackfillService.backfillAll()` for existing users.** Mitigated by the `ai.vector_search.enabled` settings flag (default `false` for existing users, opt-in via Settings).

### Neutral

- **Plugins with `db: IDatabaseAccess` capability incidentally gain access to `vec_entities` MATCH queries.** Not a new principle — ADR-007 already grants this capability to specific plugins (Calendar). The new index changes the *power*, not the *scope*, of that capability. A scoped vector-search plugin capability is deferred to a follow-up ADR if a plugin actually uses it.

## Alternatives Considered

- **Drop the BLOB column at the same time as introducing vec0.** Rejected — atomic migration is riskier (no fallback), and removing the column has downstream implications (`EntityRepository.updateEmbeddingFull` consumers, schema inspectors, debug paths) that deserve their own deprecation cycle.
- **Use FTS5-style `content='entities'` linkage instead of triggers.** Rejected — vec0 does not currently support `content=` syntax. If sqlite-vec adds it, the trigger-based path is this ADR's exit door.
- **Adopt vectorlite (HNSW) now instead of sqlite-vec native KNN.** Rejected — sqlite-vec native KNN is a smaller, more local change with a proven library; vectorlite adoption is gated on entity counts exceeding 100K in real user data per the implementation plan's open question.
- **Key `vec_entities` on `entities.rowid` instead of a TEXT metadata column.** Rejected — `entities.id` is TEXT PRIMARY KEY, so rowid is not stable across VACUUM. The codebase explicitly exposes and runs VACUUM. Joining on rowid would silently corrupt the index after the first VACUUM.
- **Add a dedicated "vector search" plugin capability so the underlying storage isn't tied to raw `db`.** Out of scope — raised as a follow-up if the External Connector path's governance ADR prompts a broader plugin-capability audit.
- **Switch to cosine distance.** Mathematically valid for unit vectors but introduces a silent semantic shift in `DuplicateSearchService` scoring. Deferred to a follow-up PR with explicit threshold rebaseline.

## References

- Implementation plan: `docs/05-implementation/2026-05-19-sqlite-vec-native-knn.md`
- `docs/04-specification/04-vector-architecture.md` — to be rewritten as part of the implementation PR
- ADR-003 (Apple sync state storage) — precedent for non-KG operational tables
- ADR-008 (Architecture Governance) — governance criteria for this ADR
- `src/repositories/interfaces/IVectorRepository.ts` — interface revised by this ADR
- `src/repositories/vector/SqliteVecRepository.ts` — implementation rewritten
- `src/repositories/RepositoryManager.ts` — composition root for vector repo activation
- `src/services/kg/search/FullTextSearchService.ts:200-260` — FTS5 trigger pattern reference
- sqlite-vec `vec0.md` — metadata column constraint semantics
- `asg017/sqlite-vss#34` — rowid stability gotcha
