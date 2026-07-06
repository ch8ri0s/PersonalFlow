---
epicNumber: 45
title: 'Semantic Embedding Substrate + Dedup MVP'
status: 'done' # verified in code on dev 2026-07-06 — EntityEventEmitter wired into EntityServiceFacade/EntityBatchService (45.1/45.3), IEmbeddingProvider + TransformersEmbeddingProvider (45.2), embedding_similar live in duplicateMatchStrategies + DuplicateCardDetails UI (45.4), EmbeddingBackfillService (45.5), dead EmbeddingCoordinator stubs removed (45.6). Sprint tracking lagged the implementation.
dependencies:
  - 2 # Local AI Infrastructure — Stories 2.3 (compute embeddings), 2.4 (provider fallback chain)
  - 4 # Duplicate Detection & Merge — Story 4.1 (AI-powered duplicate detection)
relatedEpics:
  - 3 # Search & Discovery — Story 3.2 (semantic search) is a future consumer of the same substrate
  - 11 # Relationship Intelligence — future consumer of embeddings for ranking suggestions
sourceFile: 'authored 2026-05-07 from architectural audit + brainstorming session'
authoredAt: '2026-05-07'
---

## Epic 45: Semantic Embedding Substrate + Dedup MVP

This epic wires the existing-but-unconnected embedding infrastructure (the real `EntityEmbeddingService` with queue + workers + rate limiter, the `TransformersService` MiniLM-L6-v2 model, the `entities.embedding` BLOB column, the `SqliteVecRepository`) into the entity CRUD path via a typed event bus, then uses the resulting embeddings as a new `embedding_similar` match reason in deduplication. The substrate is provider-agnostic — only `TransformersEmbeddingProvider` ships in MVP, but Story 2.4's Ollama-primary fallback chain can drop in additional providers without touching consumers.

**Why now:** Story 2.3 specified the _what_ (compute embeddings on entity create/update) and Story 4.1 declared `embedding_similar` as a match reason with weight 0.8, but the implementation was never wired. The 2026-05-06 architectural audit verified five layers of dead code: empty switch case (`case 'embedding_similar': break;` at `DuplicateScanService.ts:318`), declared-but-never-populated weight, broken `setEntityEmbeddingService` defensive check (method doesn't exist), `EmbeddingCoordinator` stub whose only consumer was deleted in Epic A3c, and `injectEntityEmbeddingService` that silently no-ops on every startup. This epic ships the working substrate + first proof-of-value consumer (semantic dedup) as a coherent, reviewable unit.

**FRs covered:** FR-SE1 through FR-SE10 (defined inline below)
**NFRs covered:** NFR-SE1 (queued async, never blocks CRUD UX), NFR-SE2 (graceful degradation when provider unavailable per Story 2.4 silent-fallback), NFR-SE3 (Story 4.1 dedup performance bar preserved: 30s for 1,000 entities), NFR-SE4 (i18n via `useTranslation()` for "Semantic similarity: X%" label), NFR-SE5 (snake_case backend / camelCase frontend on the dedup match-reason payload), NFR-SE6 (additive — only new methods on existing facades; no breaking changes to `EntityServiceFacade` public API consumers), NFR-SE7 (provenance: `entities.embedding_model` + `entities.embedding_version` populated from provider so model swaps are detectable)
**Hard dependencies:** Epic 2 (Stories 2.3, 2.4 — substrate semantics), Epic 4 (Story 4.1 — dedup pipeline this plugs into)
**Related epics:** Epic 3 (Story 3.2 semantic search will consume the same substrate via the event bus + `IEmbeddingProvider`), Epic 11 (suggestion ranking — same), Appendix A (Story A4.3 source hygiene — Story 45.6 contributes)

**Implementation reference:** `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`. The spec captures the full design (architecture, data flow, error matrix, testing strategy, phasing) and the brainstorming decision log that produced this epic.

### Design Principles

1. **Event-driven, not setter-based.** The substrate exposes a typed event bus (`EntityEventEmitter`) modelled on the existing `RelationshipEventEmitter`. Consumers subscribe via `entityService.onEntityEvent('created', handler)` rather than CRUD code holding direct references to every consumer. This keeps the substrate extensible: adding semantic search (Story 3.2) or suggestion ranking (Epic 11) later means subscribing a new handler, not touching `EntityCrudService`.
2. **Provider-agnostic.** Story 2.4 already specified Ollama-primary + Transformers.js-fallback for AI capabilities. This epic adds a typed `IEmbeddingProvider` interface so embeddings get the same swap-friendly shape as text-gen got via `AIProviderManager`. MVP ships only `TransformersEmbeddingProvider`; a future Ollama provider drops in without consumer changes.
3. **Async-by-default.** Embedding generation runs in the background queue (existing 3 workers + 10/sec rate limiter inside `EntityEmbeddingService`). Contact-create returns instantly — the user never waits on ML inference.
4. **Graceful degradation.** Provider failure (model fails to load, ABI mismatch, low memory) flips `IEmbeddingProvider.isAvailable()` to false; embedding jobs silently no-op; dedup falls back to fuzzy/phonetic-only with a single warn log. Entity CRUD operations are NEVER impacted (Story 2.4 silent-fallback).
5. **Backfill on launch.** Existing entities created before this epic shipped get embeddings via `EmbeddingBackfillService` at app start, throttled by the same rate limiter. Idempotent across restarts; failed entities are NOT auto-retried (avoid retry storms on broken models).
6. **Cleanup as part of completion.** The dead scaffolding (`injectEntityEmbeddingService`, `EmbeddingCoordinator` stub, theater contract test) gets deleted in Story 45.6 once the new wiring is verified. Source tree honestly reflects what runs in production.

---

### Story 45.1: Entity Event Emitter Infrastructure

As a developer maintaining the Knowledge Graph,
I want entity create/update operations to emit typed events,
So that subscribers (embedding service today; semantic search indexer + suggestion ranker tomorrow) can react to entity lifecycle without each caller needing explicit knowledge of every consumer.

**FRs covered:** FR-SE1 (typed event bus on entity CRUD), FR-SE2 (post-commit emit semantics — never emit for rolled-back entities), FR-SE3 (handler isolation — one subscriber's error never blocks another)
**Depends on:** None (standalone vertical slice — uses existing `EntityCrudService` + `EntityServiceFacade`)

**Acceptance Criteria:**

**Given** EntityCrudService.createEntity successfully persists an entity
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'created'` with the entity payload (FR-SE1)
**And** the IPC response is NOT blocked by subscriber work (NFR-SE1)
**And** the emit happens AFTER successful commit, not before (FR-SE2)

**Given** EntityCrudService.updateEntity successfully persists an entity update
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'updated'` with `{entity, oldEntity}` payload (FR-SE1)
**And** subscribers can compare old vs new field values to decide whether to react

**Given** EntityBatchService.batchCreate successfully commits a transaction of N entities
**When** the transaction commits
**Then** the emitter emits `'created'` once per successfully-created entity (FR-SE1)
**And** zero events are emitted if the transaction rolls back (FR-SE2)

**Given** EntityServiceFacade exposes the bus to consumers
**When** a consumer calls `entityService.onEntityEvent(event, handler)`
**Then** the handler is invoked on every matching emit
**And** errors thrown by one handler do NOT prevent other handlers from being invoked (FR-SE3)
**And** the API mirrors the existing `RelationshipEventEmitter` pattern at `src/services/kg/events/RelationshipEventEmitter.ts`

**Given** any new entity CRUD entry point is added in the future (new bulk import path, new plugin)
**When** that path uses `entityService.createEntity` or `entityService.updateEntity`
**Then** events fire automatically (NFR-SE6: additive substrate — new entry points get embeddings for free)

---

### Story 45.2: IEmbeddingProvider Interface + Transformers Adapter

As a developer evolving PersonalFLOW's AI capabilities,
I want a typed provider abstraction over embedding generation,
So that Story 2.4's fallback chain (Ollama-primary → Transformers.js-fallback) can ship for embeddings the same way it shipped for text-gen via `AIProviderManager`, without retrofitting consumers when new providers arrive.

**FRs covered:** FR-SE4 (typed `IEmbeddingProvider` interface), FR-SE6 (provenance: model id + version exposed on provider)
**Depends on:** Schema prerequisite — Phase 0 verification (2026-05-07) confirmed that 4 columns referenced by `EntityRepository.updateEmbeddingFull` (`embedding_model`, `embedding_version`, `embedding_dimensions`, `embedding_generated_at`) do NOT exist in production migrations. Test setup masks the gap by manually creating the schema. The provenance ACs below cannot ship until a migration adds these columns. The migration is included in this story's PR (not carved out as a separate story since it is intrinsically part of the provenance feature).

**Acceptance Criteria:**

**Given** the production schema before Story 45.2 ships
**When** the migration `20260507XXXXXX-add-embedding-metadata-columns.ts` is added (intrinsic prerequisite)
**Then** `entities.embedding_model TEXT`, `entities.embedding_version TEXT`, `entities.embedding_dimensions INTEGER`, and `entities.embedding_generated_at INTEGER` columns are added via `ALTER TABLE entities ADD COLUMN ...`
**And** existing rows have `NULL` values for these new columns (acceptable — they get backfilled by Story 45.5 when their embeddings get regenerated)
**And** the integration test at `tests/integration/kg/IntelligenceServiceFacade.test.ts` is updated to exercise actual migrations instead of manually creating the schema (closes the test-mask gap that hid the missing columns from the audit)

**Given** the embedding subsystem is initialized
**When** `EntityEmbeddingService` is constructed
**Then** it accepts an `IEmbeddingProvider` instead of a concrete `TransformersService` (FR-SE4)
**And** `IEmbeddingProvider` exposes `isAvailable(): Promise<boolean>`, `generateEmbedding(text: string): Promise<Float32Array>`, `dimensions: number`, `modelId: string`, `modelVersion: string`

**Given** the MVP ships only one provider
**When** the composition root builds the embedding subsystem
**Then** `TransformersEmbeddingProvider` (a thin adapter wrapping the existing `TransformersService`) is instantiated
**And** its `dimensions` returns 384 (Story 2.3 AC: 384-dim MiniLM)
**And** its `modelId` returns the MiniLM-L6 identifier (e.g. `'Xenova/all-MiniLM-L6-v2'`)
**And** its `modelVersion` returns the bundled version string

**Given** a future epic ships an `OllamaEmbeddingProvider`
**When** that provider is added at the composition root
**Then** no `EntityEmbeddingService` or downstream-consumer code changes are required
**And** Story 2.4's silent-fallback semantics extend naturally to embeddings: if Ollama is configured + available, route through it; otherwise route through Transformers

**Given** an embedding is persisted to the entities table
**When** `EntityRepository.updateEmbedding` writes the BLOB
**Then** `entities.embedding_model` is populated from `provider.modelId` (NFR-SE7: provenance, FR-SE6)
**And** `entities.embedding_version` is populated from `provider.modelVersion`
**And** future model swaps can be detected by comparing stored values to current provider values

---

### Story 45.3: Wire Embedding Generation on Entity Events

As a user creating or updating a contact,
I want an embedding to be generated automatically in the background,
So that semantic duplicate detection and semantic search work without me ever touching a "Generate Embeddings" button (per Story 2.3's "background, no UI block" AC).

**FRs covered:** FR-SE5 (subscriber wiring — embedding service consumes entity events)
**Depends on:** Story 45.1 (event emitter), Story 45.2 (provider interface)

**Acceptance Criteria:**

**Given** EntityEmbeddingService and EntityServiceFacade are both initialized
**When** the composition root completes wiring
**Then** `embeddingService.registerEntityEventListeners(entityService)` has been called
**And** the existing dead `injectEntityEmbeddingService` setter check at `src/electron/serviceManager.ts:215-227` is removed (covered by Story 45.6)

**Given** a Contact or Company entity is created (Story 2.3 AC: "a new entity is created or modified")
**When** the `'created'` event fires
**Then** the embedding service enqueues a job for that entity (FR-SE5)
**And** within ~3 seconds the entity row's `embedding` column is populated (Story 2.3 AC: BLOB storage)
**And** `embedding_status = 'ready'` is set on the entity row (matches the canonical values defined by migration `20251104000000-add-embedding-status.ts`: `none` / `pending` / `ready` / `failed`. Story 2.3's literal AC text says `'complete'` but the implemented vocabulary is `'ready'` — Epic 45 honors the implementation; aligning Story 2.3's literal text is a follow-up doc edit if desired)

**Given** a Contact's `name`, `company`, or `notes` field is updated
**When** the `'updated'` event fires
**Then** `hasSearchableFieldsChanged(entity, oldEntity)` returns true
**And** the embedding is regenerated to reflect the new content (Story 2.3 AC: regen on key-field change)

**Given** a Contact's non-searchable field (e.g. `last_contacted` timestamp, internal flag) is updated
**When** the `'updated'` event fires
**Then** `hasSearchableFieldsChanged(entity, oldEntity)` returns false
**And** the embedding is NOT regenerated (avoid wasted ML compute on irrelevant changes)

**Given** the provider is unavailable (Story 2.4 fallback chain exhausted; e.g., Transformers.js failed to load)
**When** an event fires
**Then** the embedding job is logged but no-op'd (NFR-SE2)
**And** the user sees no error
**And** entity CRUD operations are NOT impacted (Story 2.4 silent fallback)

**Given** events fire from any of the existing CRUD entry points (manual save, CSV bulk import, LinkedIn extension capture, Apple Contacts plugin sync, batch operations)
**When** entities are created via that path
**Then** embeddings get generated for free — no per-entry-point wiring is required (NFR-SE6: additive substrate)

---

### Story 45.4: Populate `embedding_similar` Match Reason in Dedup

As a user reviewing potential duplicates,
I want the system to flag pairs that are SEMANTICALLY similar even when their names/emails differ,
So that I catch duplicates like "Bob Smith" and "Robert Smith @ Acme" that string-based matching misses.

**FRs covered:** FR-SE7 (cosine-similarity scoring + threshold), FR-SE8 (UI surfaces the new match reason with a human-readable label)
**Depends on:** Story 45.3 (embeddings actually exist on entities)

**Acceptance Criteria:**

**Given** the duplicate detection scan compares two contacts as candidate pairs (Story 4.1)
**When** both contacts have computed embeddings
**Then** cosine similarity is computed between their embedding vectors (FR-SE7)
**And** if similarity ≥ `COSINE_THRESHOLD` (default 0.85), an `embedding_similar` match reason is added to the pair
**And** the reason's score contributes weight 0.8 × cosine to the pair's confidence score (matching the existing weight at `duplicateMatchStrategies.ts:101`, which has been declared but never populated)

**Given** the dead `case 'embedding_similar': break;` at `src/services/kg/workflows/DuplicateScanService.ts:318`
**When** Story 45.4 ships
**Then** that switch case calls the new `checkEmbeddingSimilar` strategy
**And** the strategy populates the `reasons` array with `{ type: 'embedding_similar', score: ... }` payload (NFR-SE5: snake_case backend field naming)

**Given** one or both contacts in a candidate pair lack a computed embedding
**When** the embedding-similar check runs
**Then** the check skips silently (no reason added)
**And** other match reasons (similar name, same email, phone match) still apply normally
**And** the pair is re-evaluated on the next dedup pass when embeddings land

**Given** the duplicate review queue displays a flagged pair (Story 4.2)
**When** the pair includes an `embedding_similar` reason
**Then** the UI surfaces a human-readable label such as "Semantic similarity: 92%" alongside other reasons (FR-SE8)
**And** the label uses i18n key (e.g. `dedup.matchReason.embeddingSimilar`) (NFR-SE4)

**Given** the dedup scan runs on a dataset of up to 1,000 entities
**When** the embedding-similar check is added to each candidate pair
**Then** the scan still completes within 30 seconds (NFR-SE3: Story 4.1 performance AC preserved)
**And** the additional cost is bounded by the candidate-pair count from blocking, NOT entity count squared

---

### Story 45.5: Backfill Embeddings for Existing Entities on App Start

As a user upgrading PersonalFLOW from a version without semantic dedup,
I want my existing contacts and companies to receive embeddings without me doing anything,
So that semantic duplicate detection works against my full dataset, not just newly-added entities.

**FRs covered:** FR-SE9 (background backfill on app start), FR-SE10 (idempotency — resumable across restarts)
**Depends on:** Story 45.3 (the live event-driven path must work first; backfill enqueues into the same queue)

**Acceptance Criteria:**

**Given** the app starts and EntityEmbeddingService is initialized
**When** EmbeddingBackfillService.start() runs
**Then** it queries entities of type Contact or Company where `embedding IS NULL` and `embedding_status` is null or NOT in ('failed') and `is_current = 1` (FR-SE9)
**And** enqueues each via `EntityEmbeddingService.queueEmbeddingGeneration`
**And** processes them through the existing 3-worker queue with 10/sec rate limit

**Given** backfill is in progress
**When** the user uses the app normally
**Then** UI is not blocked
**And** dedup scans run with whatever embeddings are available at query time (Story 45.4: pairs lacking embeddings skip silently)
**And** progress is logged every 50 entities (e.g. `'EmbeddingBackfill: 247 / 1,053 done'`)

**Given** the app is closed mid-backfill
**When** the app restarts
**Then** backfill resumes from where it left off (FR-SE10)
**And** entities with `embedding_status = 'ready'` or `'pending'` are skipped (idempotency)
**And** entities with `embedding_status = 'failed'` are NOT auto-retried (avoid retry storms on broken models; user-triggered manual retry from settings is a follow-up epic)

**Given** the dataset is large (e.g. 5,000+ contacts after a major CSV import)
**When** backfill runs
**Then** the rate limiter (10/sec) prevents thread-pool starvation and battery drain
**And** the backfill completes in roughly N/10 seconds (e.g. 5,000 entities ≈ 8 minutes)
**And** the user can use the app throughout — semantic dedup quality improves progressively

---

### Story 45.6: Remove Dead Embedding-Coordinator Stubs

As a developer maintaining the codebase,
I want the dead embedding-related stubs removed once Stories 45.1-45.5 ship,
So that the source tree honestly reflects what runs in production (per Appendix A / Story A4.3 source-hygiene goals).

**FRs covered:** None (pure cleanup; reduces line count and removes silent-no-op traps that previously hid feature failure)
**Depends on:** Stories 45.3 (event-driven embedding wiring) and 45.5 (backfill) merged AND verified working in production for at least one release cycle

**Acceptance Criteria:**

**Given** the new event-driven substrate is verified working
**When** Story 45.6 ships
**Then** `src/electron/serviceManager.ts:215-227` (the dead `injectEntityEmbeddingService` setter check that called a non-existent `setEntityEmbeddingService` method) is deleted
**And** `src/electron/services/EmbeddingCoordinator.ts` (stub whose only consumer was deleted in Epic A3c) is deleted
**And** `tests/unit/electron/services/EmbeddingCoordinator.test.ts` (theater contract test that mocks the entire module rather than testing real behavior) is deleted

**Given** the cleanup PR is opened
**When** typecheck and tests run
**Then** no other production code imports the deleted symbols (verified via `grep -rn "injectEntityEmbeddingService\|EmbeddingCoordinator" src tests`)
**And** the changes are pure deletions (no behavior changes — substrate already lives in Stories 45.1-45.5)
**And** total LOC reduction is approximately 76 (EmbeddingCoordinator) + 12 (injectEntityEmbeddingService) + 207 (theater test) ≈ 295 LOC

**Given** future contributors search for "EmbeddingCoordinator" expecting the documented "stub for KG architecture" pattern
**When** Story 45.6 has shipped
**Then** they find nothing (clean state)
**And** the real `EntityEmbeddingService` (already named, already real) is the only embedding orchestration class
