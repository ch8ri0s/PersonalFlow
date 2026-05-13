# Epic 45 / Story 45.2 — IEmbeddingProvider Interface + Transformers Adapter

> Implementation plan + execution log for Story 45.2 of Epic 45 (Semantic Embedding Substrate + Dedup MVP). Lighter ceremony than Story 45.1 — plan and implementation ship in the same PR.

**Goal:** Introduce the typed `IEmbeddingProvider` abstraction so the embedding subsystem is provider-agnostic. MVP ships only `TransformersEmbeddingProvider` (a thin adapter wrapping the existing `TransformersService`); a future epic adds `OllamaEmbeddingProvider` for Metal-accelerated local inference. Also lands the prerequisite schema migration that adds 4 metadata columns (`embedding_model`, `embedding_version`, `embedding_dimensions`, `embedding_generated_at`) which the existing `EntityRepository.updateEmbeddingFull` writes to but which never had a real migration (test setup masked the gap).

**Architecture:** New `IEmbeddingProvider` interface declares `isAvailable()`, `generateEmbedding(text)`, `dimensions`, `modelId`, `modelVersion`. `TransformersEmbeddingProvider` is a 1-class adapter that delegates to the existing `TransformersService`. `EntityEmbeddingService` constructor changes from `transformersService?: TransformersService` to `provider?: IEmbeddingProvider` — internal `isAvailable()` and `generateEmbedding` calls swap to the provider's interface. Composition root (`intelligence-services.ts:151`) builds `new TransformersEmbeddingProvider(transformersService)` and passes it. `storeEmbeddingBuffer` is extended to write `embedding_model` + `embedding_version` + `embedding_dimensions` from the provider. Integration test seed switches from manual `CREATE TABLE` to running real migrations.

**Tech Stack:** TypeScript 5.9, better-sqlite3 + SQLite 3.51 ALTER TABLE, Vitest 4.

**BMAD reference:** `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` Story 45.2 (post-amendments PR #361 added the schema migration as an intrinsic prerequisite).

---

## Phase 0 finding (already verified)

`EntityRepository.updateEmbeddingFull` (`src/repositories/EntityRepository.ts:421-449`) has been writing to 4 columns that don't exist in any production migration:
- `embedding_model`
- `embedding_version`
- `embedding_generated_at`
- `embedding_dimensions`

The integration test (`tests/integration/kg/IntelligenceServiceFacade.test.ts`) masks this by manually creating a schema with those columns. Production is unaffected today because **no production code calls `updateEmbeddingFull`** — the active path is `storeEmbeddingBuffer` → `entityRepository.updateEmbedding(id, buffer)` which only writes the BLOB. Story 45.2 fixes both: adds the migration AND extends the production path to use the metadata columns.

## File structure

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `src/database/migrations/20260508120000-add-embedding-metadata-columns.ts` | `ALTER TABLE entities ADD COLUMN` for the 4 missing columns. Idempotent (skip when already present, mirroring `20260503000000-drop-encrypted-properties.ts` pattern). |
| **NEW** | `src/services/kg/embedding/providers/IEmbeddingProvider.ts` | Provider-agnostic interface. Exposes `isAvailable()`, `generateEmbedding(text)`, `dimensions`, `modelId`, `modelVersion`. |
| **NEW** | `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` | Thin adapter wrapping the existing `TransformersService`. Implements `IEmbeddingProvider`. |
| **NEW** | `tests/unit/services/kg/embedding/providers/TransformersEmbeddingProvider.test.ts` | Verifies `isAvailable()`, `generateEmbedding()` delegation, `dimensions === 384`, `modelId`/`modelVersion` propagation. |
| **MODIFY** | `src/services/kg/EntityEmbeddingService.ts` | Constructor accepts `IEmbeddingProvider?` instead of `TransformersService?`. Internal calls to `this.transformersService.isAvailable()` / `.generateEmbedding()` swap to `this.provider.*`. |
| **MODIFY** | `src/services/kg/embedding/EmbeddingGenerationHelpers.ts` | `storeEmbeddingBuffer` extended to also write `embedding_model`, `embedding_version`, `embedding_dimensions` via `EntityRepository.updateEmbeddingFull` instead of the BLOB-only `updateEmbedding`. Provider passed in via the existing `entityRepository` parameter object — extend it to also include the provider's metadata. |
| **MODIFY** | `src/electron/initialization/intelligence-services.ts:151` | Build `new TransformersEmbeddingProvider(transformersService)` and pass to `EntityEmbeddingService` constructor. |
| **MODIFY** | `tests/integration/kg/IntelligenceServiceFacade.test.ts` | Replace manual `CREATE TABLE entities (...)` schema with running real migrations. Verify `embedding_model` and `embedding_dimensions` are populated by `storeEmbeddingBuffer` (was being set by test mock; now must come from provider). |

## Tasks

### Task 1 — Migration: add 4 metadata columns

- Create `src/database/migrations/20260508120000-add-embedding-metadata-columns.ts`
- 4 idempotent `ALTER TABLE entities ADD COLUMN` statements (TEXT for model + version, INTEGER for dimensions + generated_at)
- Down migration: SQLite 3.35+ `DROP COLUMN` (mirror the `drop-encrypted-properties` pattern)
- Console-log on skip (column already present) + on success
- Run `npm run migration:up` against the dev DB to verify it applies cleanly

### Task 2 — `IEmbeddingProvider` interface + `TransformersEmbeddingProvider` adapter

- Create `src/services/kg/embedding/providers/IEmbeddingProvider.ts` (~15 LOC interface)
- Create `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` (~40 LOC adapter)
- Adapter wraps `TransformersService`:
  - `isAvailable()` → delegates to existing TransformersService availability check (or returns true if the service is non-null)
  - `generateEmbedding(text)` → delegates to `TransformersService.generateEmbedding(text)` and unwraps the `ServiceResult<EmbeddingResult>` to a `Float32Array` (matching the interface's return type)
  - `dimensions: 384`, `modelId`, `modelVersion` come from the wrapped service's config
- Unit tests: 4-5 tests covering happy path (delegation) + unavailable path (provider returns false) + the metadata properties

### Task 3 — Refactor `EntityEmbeddingService` to consume `IEmbeddingProvider`

- Constructor parameter rename: `transformersService?: TransformersService` → `provider?: IEmbeddingProvider`
- Field rename: `private transformersService?` → `private provider?`
- Internal call sites:
  - Line 90 `isAvailable()` → `!!this.provider && !!this.vectorRepository` (or call `this.provider.isAvailable()`)
  - Line 130 `this.transformersService!.generateEmbedding(text)` → `this.provider!.generateEmbedding(text)` — note the return type changes (was `ServiceResult<EmbeddingResult>`, now `Promise<Float32Array>`)
  - Line 208 same pattern
  - Line 335 event-handler binding — change reference
- Update existing unit tests for `EntityEmbeddingService` (they likely construct with a mock TransformersService; switch to a mock IEmbeddingProvider)

### Task 4 — Wire composition root

- `src/electron/initialization/intelligence-services.ts:151`:
  - Add `import { TransformersEmbeddingProvider } from '../../services/kg/embedding/providers/TransformersEmbeddingProvider';`
  - Build `const embeddingProvider = new TransformersEmbeddingProvider(transformersService);`
  - Pass `embeddingProvider` to `new EntityEmbeddingService(db, embeddingProvider, vectorRepository, entityRepository)`

### Task 5 — Extend `storeEmbeddingBuffer` to write metadata columns

- `src/services/kg/embedding/EmbeddingGenerationHelpers.ts:93-107`:
  - Change the `entityRepository` parameter shape to also include `updateEmbeddingFull` (or accept a richer object that has both methods)
  - Extend the function to take `provider: IEmbeddingProvider` (or just the metadata fields) so it can pass `modelId`, `modelVersion`, `dimensions` to `updateEmbeddingFull`
  - Internal call switches from `updateEmbedding(id, buffer)` to `updateEmbeddingFull(id, { embedding, embeddingModel, embeddingVersion, embeddingDimensions })`

### Task 6 — Fix the integration test

- `tests/integration/kg/IntelligenceServiceFacade.test.ts`:
  - Replace manual `CREATE TABLE entities (...)` setup with a helper that runs the real migrations (or the subset of them needed to get the entities table)
  - The expected `row.embedding_model` value will now come from the actual provider (`'Xenova/all-MiniLM-L6-v2'` or whatever `TransformersEmbeddingProvider.modelId` returns), NOT the test's hardcoded `'local'`
  - Update the test assertions accordingly

### Task 7 — Verification + commit + push + PR

- `find . -maxdepth 3 -name "*.tsbuildinfo" -delete && npm run typecheck`
- `npm run lint`
- `npx vitest run tests/unit/services/kg/embedding/ tests/unit/services/kg/EntityEmbeddingService.test.ts tests/integration/kg/IntelligenceServiceFacade.test.ts`
- `git push -u origin feature/epic-45-story-2-iembeddingprovider`
- `gh pr create --title "feat(embeddings): Epic 45 / Story 45.2 — IEmbeddingProvider abstraction + metadata migration"`

## Verification (per-task gates already embedded above)

- `npm run typecheck` clean (clear `*.tsbuildinfo` first per memory rule)
- `npm run lint --max-warnings=0` clean
- All affected unit + integration tests pass; pre-existing baseline preserved
- husky pre-push gate clean

## Out of scope

- `EmbeddingCoordinator` stub deletion → Story 45.6
- Wiring `EntityEmbeddingService.registerEntityEventListeners(facade)` to actually start enqueuing on entity events → Story 45.3
- `OllamaEmbeddingProvider` implementation → separate future epic
- Refactor of `RelationshipEventEmitter` to use `BaseTypedEventEmitter` → separate cleanup PR

## Notes

- This story finally activates the `embedding_model`, `embedding_version`, `embedding_dimensions`, `embedding_generated_at` columns that have been silently flagged-as-needed since the original `updateEmbeddingFull` was written. Production behavior change: each persisted embedding now carries its provenance metadata.
- The integration test mask (manual CREATE TABLE in test setup) was the smoking gun for Phase 0's "schema gap" finding. Closing that mask in Task 6 prevents the same class of bug from being silently re-introduced.
