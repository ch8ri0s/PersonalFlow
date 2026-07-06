# Story 45.2: IEmbeddingProvider Interface + Transformers Adapter

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer evolving PersonalFLOW's AI capabilities,
I want a typed provider abstraction over embedding generation plus the schema columns to record provenance,
so that Story 2.4's fallback chain (Ollama-primary → Transformers.js-fallback) can ship for embeddings the same way it shipped for text-gen via `AIProviderManager`, without retrofitting consumers when new providers arrive.

**Epic context:** Story 45.1 gave us the event bus. Story 45.2 gives the substrate a swap-friendly shape: a typed `IEmbeddingProvider` that `EntityEmbeddingService` depends on instead of a concrete `TransformersService`. MVP ships only `TransformersEmbeddingProvider` (a thin adapter over the existing MiniLM-L6-v2 `TransformersService`). A future `OllamaEmbeddingProvider` drops in at the composition root with zero consumer changes.

**Intrinsic prerequisite — schema migration.** Phase 0 verification (2026-05-07) found that four columns referenced by `EntityRepository.updateEmbeddingFull` (`embedding_model`, `embedding_version`, `embedding_dimensions`, `embedding_generated_at`) did NOT exist in any production migration; the integration test masked the gap by hand-creating the schema. The provenance ACs cannot ship without a migration adding these columns, so the migration is part of THIS story's PR (not a separate story — it is intrinsic to the provenance feature).

**Audience:** Backend only. No renderer changes.

## Acceptance Criteria

1. **AC1 — Migration adds embedding-metadata columns.** A migration `20260508XXXXXX-add-embedding-metadata-columns.ts` adds, via `ALTER TABLE entities ADD COLUMN`: `embedding_model TEXT`, `embedding_version TEXT`, `embedding_dimensions INTEGER`, `embedding_generated_at INTEGER`. Existing rows get `NULL` for these columns (acceptable — Story 45.5 backfill populates them when embeddings are regenerated). The migration is idempotent: it reads `pragma table_info('entities')` and skips any column already present. `down()` drops each column if present (SQLite 3.35+ native `DROP COLUMN`; the bundled better-sqlite3 ships SQLite 3.51).

2. **AC2 — Integration test exercises real migrations (closes the mask).** `tests/integration/kg/IntelligenceServiceFacade.test.ts` is updated to run the actual migration chain instead of manually `CREATE TABLE`-ing a schema that already contains the embedding-metadata columns. This closes the test-mask gap that hid the missing columns from the 2026-05-06 audit (MEMORY: `test-setup-masks-migration-gap`).

3. **AC3 — `IEmbeddingProvider` interface.** `src/services/kg/embedding/providers/IEmbeddingProvider.ts` declares an interface exposing: `isAvailable(): boolean | Promise<boolean>`, `generateEmbedding(text: string): Promise<Float32Array>`, `readonly dimensions: number`, `readonly modelId: string`, `readonly modelVersion: string` (FR-SE4). Doc-block references Story 2.4 silent-fallback semantics and NFR-SE7 provenance.

4. **AC4 — `EntityEmbeddingService` depends on the interface.** `EntityEmbeddingService`'s constructor accepts an `IEmbeddingProvider` (optional, for graceful degradation) rather than a concrete `TransformersService` (FR-SE4). `isAvailable()` returns true only when both a provider AND a vector repository are present.

5. **AC5 — `TransformersEmbeddingProvider` adapter.** `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` implements `IEmbeddingProvider` by wrapping the existing `TransformersService`. `dimensions` returns `384` (Story 2.3: 384-dim MiniLM). `modelId` returns `'Xenova/all-MiniLM-L6-v2'`. `modelVersion` returns the bundled version string. Config is injectable (`{ modelId?, modelVersion?, dimensions? }`) with those three as defaults. `generateEmbedding` unwraps the wrapped service's `ServiceResult<EmbeddingResult>` envelope and throws on `!success || !data`.

6. **AC6 — Provider swap requires no consumer changes.** When a future epic adds an `OllamaEmbeddingProvider` at the composition root, no `EntityEmbeddingService` or downstream-consumer code changes are required (FR-SE4). Story 2.4's silent-fallback extends naturally: if Ollama is configured + available, route through it; otherwise Transformers.

7. **AC7 — Provenance persisted on embedding write.** When an embedding BLOB is persisted, `entities.embedding_model` is populated from `provider.modelId` and `entities.embedding_version` from `provider.modelVersion` (FR-SE6, NFR-SE7). This flows through `EntityRepository.updateEmbeddingFull({ embedding, embeddingModel, embeddingVersion, embeddingDimensions })`, which also stamps `embedding_generated_at = CURRENT_TIMESTAMP`. Future model swaps are detectable by comparing stored values against the current provider's.

## Tasks / Subtasks

- [ ] **Task 1 — Migration** (AC: 1)
  - [ ] 1.1 `npm run migration:create add-embedding-metadata-columns` → implement `up(db)` iterating a `COLUMNS` spec array, guarding each with `pragma table_info('entities')` presence check before `db.exec(ALTER TABLE ...)`.
  - [ ] 1.2 `down(db)` drops each column if present. Use `console.log` breadcrumbs (matching the repo's migration logging convention).
  - [ ] 1.3 Verify `npm run migration:up` then `migration:down` round-trips cleanly on a fresh DB.

- [ ] **Task 2 — Provider interface** (AC: 3)
  - [ ] 2.1 Create `src/services/kg/embedding/providers/IEmbeddingProvider.ts` with the five members from AC3. Keep it a pure type file (no runtime imports).

- [ ] **Task 3 — Transformers adapter** (AC: 5, 7)
  - [ ] 3.1 Create `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` implementing `IEmbeddingProvider`, wrapping `TransformersService`. `DEFAULT_CONFIG = { modelId: 'Xenova/all-MiniLM-L6-v2', modelVersion: '1.0.0', dimensions: 384 }`.
  - [ ] 3.2 `isAvailable()` returns `!!this.transformersService` (model-loaded state is verified lazily on first `generateEmbedding`, which the underlying pipeline manager loads-on-demand and caches).
  - [ ] 3.3 `generateEmbedding(text)` calls `transformersService.generateEmbedding(text)`, throws on `!result.success || !result.data`, returns `result.data.embedding`.

- [ ] **Task 4 — Depend on the interface in `EntityEmbeddingService`** (AC: 4)
  - [ ] 4.1 Constructor signature `(db, provider?: IEmbeddingProvider, vectorRepository?, entityRepository?)`. `isAvailable()` = `!!provider && !!vectorRepository`.

- [ ] **Task 5 — Provenance write plumbing** (AC: 7)
  - [ ] 5.1 In the queue store helper (`EmbeddingQueueHelpers.storeQueuedEmbedding`), call `entityRepository.updateEmbeddingFull(entityId, { embedding, embeddingModel: provider.modelId, embeddingVersion: provider.modelVersion, embeddingDimensions: provider.dimensions })`.
  - [ ] 5.2 Confirm `EntityEmbeddingRepository.updateEmbeddingFull` writes all four columns + `embedding_generated_at = CURRENT_TIMESTAMP` + `updated_at`.

- [ ] **Task 6 — Tests** (AC: 1–7)
  - [ ] 6.1 Migration unit test: idempotent re-run is a no-op; `down` drops columns; up/down round-trip.
  - [ ] 6.2 `TransformersEmbeddingProvider` unit test: `dimensions === 384`, `modelId === 'Xenova/all-MiniLM-L6-v2'`, `generateEmbedding` throws on wrapped `success:false`, returns the Float32Array on success.
  - [ ] 6.3 Update `tests/integration/kg/IntelligenceServiceFacade.test.ts` to run real migrations (AC2) and assert `embedding_model` / `embedding_version` / `embedding_dimensions` are populated after an embedding write.

## Dev Notes

### Current implementation state (READ FIRST — this substrate already exists)

All Story 45.2 code is present in the branch. Verify against ACs and fill test gaps; do not re-architect.

- **Migration present:** `src/database/migrations/20260508120000-add-embedding-metadata-columns.ts` — idempotent `pragma table_info` guard, all four columns, native `DROP COLUMN` in `down`. Doc-block explains the Phase 0 audit finding. **AC1 satisfied.**
- **Status migration (dependency, already shipped):** `src/database/migrations/20251104000000-add-embedding-status.ts` adds `embedding_status TEXT DEFAULT 'none'`, the `embeddings_errors` table, and indexes. Canonical status vocabulary = `none | pending | ready | failed`.
- **Interface present:** `src/services/kg/embedding/providers/IEmbeddingProvider.ts` (49 lines) — exact five-member shape from AC3, doc-block cites Story 2.4 + NFR-SE7. **AC3 satisfied.**
- **Adapter present:** `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` (69 lines) — `DEFAULT_CONFIG` = MiniLM/1.0.0/384; `generateEmbedding` unwraps `ServiceResult` and throws on failure. **AC5 satisfied.**
- **Service depends on interface:** `src/services/kg/EntityEmbeddingService.ts:71–95` — constructor takes `provider?: IEmbeddingProvider`; `isAvailable()` = `!!provider && !!vectorRepository`. **AC4 satisfied.**
- **Provenance write:** `src/services/kg/embedding/EmbeddingQueueHelpers.ts` (`storeQueuedEmbedding`) calls `updateEmbeddingFull(item.entityId, { embedding, embeddingModel: provider.modelId, embeddingVersion: provider.modelVersion, ... })`; `src/repositories/entity/EntityEmbeddingRepository.ts:67–95` writes all four columns + `embedding_generated_at`. **AC7 satisfied.**

Residual verification work most likely concentrates in **AC2** (does `IntelligenceServiceFacade.test.ts` run real migrations, or does it still hand-create the schema?). Current test asserts `row.embedding_model === 'local'` and `embedding_dimensions === 384` (lines ~118–161) — note the `'local'` value comes from the legacy `storeEmbedding` path, distinct from the provider-driven `updateEmbeddingFull` path. Reconcile: confirm which write path the production event pipeline (Story 45.3) actually uses and that the test asserts against the real migration schema.

### Patterns and constraints

- **Fix shipped migrations forward, never in place** (MEMORY: `fix-shipped-migration-forward-not-in-place`). If the metadata migration needs a change after ship, add a new migration.
- **Idempotent DDL guard** — `ALTER TABLE ADD COLUMN` throws on a duplicate column; the `pragma table_info` presence check is load-bearing for re-runs and for DBs where a dev already had the column.
- **`ON CONFLICT` needs a UNIQUE constraint** (MEMORY) — not relevant here (pure column adds), noted so the dev doesn't reach for upsert semantics.
- **Provider is optional by design** — `EntityEmbeddingService` must degrade gracefully when no provider is injected (`isAvailable()` false → jobs no-op). This is the seam Story 45.3 relies on for silent fallback.
- **Naming:** DB columns snake_case (`embedding_model`); the `updateEmbeddingFull` argument object is a TS value object → camelCase (`embeddingModel`). This snake↔camel split at the repo boundary is intentional.

### Testing strategy

- Migration tests run against a real better-sqlite3 in-memory/temp DB. Assert idempotency by calling `up` twice.
- The AC2 integration-test fix is the highest-value change: it must instantiate the schema via the migration runner so a future dropped-column regression fails a test instead of silently passing on a hand-built schema.

### What this story does NOT do

- Does NOT implement `OllamaEmbeddingProvider` — MVP is Transformers-only; the interface just leaves the door open.
- Does NOT wire the provider into the event pipeline (that is Story 45.3).
- Does NOT backfill provenance onto existing NULL rows (Story 45.5 does that when it regenerates).

### Project Structure Notes

Files (already present — verify, do not recreate):

- `src/database/migrations/20260508120000-add-embedding-metadata-columns.ts`
- `src/services/kg/embedding/providers/IEmbeddingProvider.ts`
- `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts`
- `src/services/kg/EntityEmbeddingService.ts` (constructor takes `IEmbeddingProvider`)
- `src/services/kg/embedding/EmbeddingQueueHelpers.ts` (provenance write)
- `src/repositories/entity/EntityEmbeddingRepository.ts` (`updateEmbeddingFull`)

File to UPDATE for AC2: `tests/integration/kg/IntelligenceServiceFacade.test.ts`.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.2: IEmbeddingProvider Interface + Transformers Adapter".
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.
- Provider provenance sink: `src/repositories/entity/EntityEmbeddingRepository.ts` (`updateEmbeddingFull`, `findWithoutEmbeddings`).
- Wrapped model service: `src/services/kg/TransformersService.ts`.
- Story 2.3 (compute embeddings, 384-dim MiniLM) and Story 2.4 (provider fallback chain): `_bmad-output/implementation-artifacts/2-3-compute-entity-similarity-embeddings.md`, `2-4-ai-provider-fallback-chain.md`.
- MEMORY.md → `test-setup-masks-migration-gap`, `fix-shipped-migration-forward-not-in-place`, `idatabaseaccess-exec-for-ddl`.

## Previous Story Intelligence (Story 45.1)

- **Bus exists and fires post-commit.** `EntityServiceFacade.onEntityEvent` + `EntityEventEmitter` (extends `BaseTypedEventEmitter`) emit `'created'`/`'updated'` with `EntityEventPayload` after successful commit. Story 45.3 subscribes the embedding service to these; 45.2's provider is what that subscriber will call.
- **Emits are `void emitAsync(...)`** — never awaited — so ML inference in a subscriber never blocks CRUD. The provider's `generateEmbedding` runs on the queue worker pool, off the emit path.
- **`EntityEventPayload` shape** = `{ entity, oldEntity?, metadata?, userId?, timestamp }`. `updated` always carries `oldEntity`.
- **Shared-emitter caveat** carried forward from 45.1 Open Question 1: facade + batch service must share one emitter for batch-created entities to reach subscribers.

## Open Questions for Architect (resolve before merging the story PR)

1. **`modelVersion` source of truth.** The adapter hardcodes `'1.0.0'` as the bundled MiniLM version. Should this instead read the model card / package version so a real model bump is reflected without a code edit? Hardcoded is fine for MVP but flag for the Ollama epic.
2. **Two write paths.** `updateEmbedding` (BLOB-only, legacy) vs `updateEmbeddingFull` (BLOB + provenance). Confirm the production event pipeline routes exclusively through `updateEmbeddingFull` so provenance is never silently skipped, and that the `IntelligenceServiceFacade.test.ts` `'local'` model assertion is updated to the provider-driven value.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
