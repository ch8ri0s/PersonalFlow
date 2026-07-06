# Story 45.3: Wire Embedding Generation on Entity Events

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user creating or updating a contact,
I want an embedding to be generated automatically in the background,
so that semantic duplicate detection and semantic search work without me ever touching a "Generate Embeddings" button (per Story 2.3's "background, no UI block" AC).

**Epic context:** Story 45.1 built the event bus; Story 45.2 built the provider abstraction. Story 45.3 is the **single integration point** that connects them: it subscribes `EntityEmbeddingService` to `EntityServiceFacade`'s `'created'`/`'updated'` events at the composition root, activating the full `event → queue → provider → embedding-write` pipeline. Until this wiring exists, every entity create/update emits into the void.

**Audience:** Backend only. No renderer changes.

**Design principles honored:** async-by-default (embedding runs on the existing 3-worker / 10-rps queue; contact-create returns instantly) and graceful degradation (provider unavailable → jobs no-op, CRUD never impacted, single warn log).

## Acceptance Criteria

1. **AC1 — Listener registration at composition root.** When the composition root finishes building the embedding subsystem, `embeddingService.registerEntityEventListeners(entityService)` has been called exactly once, subscribing to `'created'` and `'updated'` on the shared `EntityServiceFacade` emitter (FR-SE5). The dead `injectEntityEmbeddingService` setter check is NOT present (its removal is owned by Story 45.6; this story must not reintroduce it).

2. **AC2 — Embed on create.** When a Contact or Company entity is created and the `'created'` event fires, the embedding service enqueues a job for that entity (FR-SE5). Within ~3 seconds the entity row's `embedding` BLOB is populated and `embedding_status = 'ready'` is set. NOTE: the implemented status vocabulary is `none | pending | ready | failed` (migration `20251104000000-add-embedding-status.ts`). Story 2.3's literal AC text says `'complete'`; Epic 45 honors the implementation (`'ready'`) — aligning Story 2.3's text is a follow-up doc edit, not a code change here.

3. **AC3 — Regenerate only on searchable-field change.** When a Contact's `name`, `company`, or `notes` (searchable) field is updated and `'updated'` fires, `hasSearchableFieldsChanged(oldEntity, newProperties)` returns true and the embedding is regenerated to reflect the new content (Story 2.3: regen on key-field change).

4. **AC4 — No regen on irrelevant change.** When a non-searchable field (e.g. `last_contacted` timestamp, an internal flag) is updated, `hasSearchableFieldsChanged` returns false and the embedding is NOT regenerated (avoid wasted ML compute).

5. **AC5 — Graceful degradation when provider unavailable.** When the provider is unavailable (Story 2.4 fallback chain exhausted; e.g. Transformers.js failed to load, ABI mismatch, low memory), an event still fires but the embedding job is logged and no-op'd (NFR-SE2). The user sees no error, and entity CRUD operations are NOT impacted (Story 2.4 silent-fallback). Determined by `EntityEmbeddingService.isAvailable()` (`!!provider && !!vectorRepository`).

6. **AC6 — Handler error isolation.** An error thrown while handling a `'created'` or `'updated'` event is caught inside the listener, logged with the entity id, and never propagates to crash the emitter or block sibling handlers (relies on Story 45.1's `Promise.allSettled` isolation plus a try/catch inside each listener).

7. **AC7 — Every CRUD entry point gets embeddings for free.** Events firing from any existing create path (manual save, CSV bulk import, LinkedIn extension capture, Apple Contacts plugin sync, `EntityBatchService` batch ops) produce embeddings with no per-entry-point wiring (NFR-SE6: additive substrate). This falls out of AC1 + Story 45.1 as long as all paths route through the facade/batch emitter.

## Tasks / Subtasks

- [ ] **Task 1 — Listener registration on the service** (AC: 1, 6)
  - [ ] 1.1 `EntityEmbeddingService.registerEntityEventListeners(entityService: EntityEventSubscriber)` subscribes `'created'` → `handleEntityCreated(payload.entity)` and `'updated'` → (guard `payload.oldEntity`) `handleEntityUpdated(payload.entity, payload.oldEntity)`. Each subscriber body wraps its handler in try/catch, logging `{ entityId, error }` on failure (AC6).
  - [ ] 1.2 `EntityEventSubscriber` is a narrow interface (`{ onEntityEvent(event, handler): void }`) so a future emit-shape change trips the compiler here instead of silently zombie-ing the listener (MEMORY: `narrow-handler-service-interfaces`).

- [ ] **Task 2 — Create/update handlers** (AC: 2, 3, 4, 5)
  - [ ] 2.1 `handleEntityCreated(entity, ctx)`: if `!ctx.isAvailable || !ctx.shouldGenerateEmbedding(entity.type)` → debug-log and return (AC5). Else `updateEmbeddingStatus(id,'pending')` → `queueEmbeddingGeneration(entity,'normal')`; on throw, `trackEmbeddingError` + status `'failed'`.
  - [ ] 2.2 `handleEntityUpdated(entity, oldEntity, ctx)`: same availability/type gate; then `if (!ctx.hasSearchableFieldsChanged(oldEntity, entity.properties ?? {})) return;` (AC4). Else enqueue regeneration (AC3).
  - [ ] 2.3 `shouldGenerateEmbedding` allows `Contact, Company, Email, Phone, Meeting, Note`.

- [ ] **Task 3 — Composition-root wiring** (AC: 1, 7)
  - [ ] 3.1 In `src/electron/initialization/intelligence-services.ts`, build `TransformersEmbeddingProvider(transformersService)` → `EntityEmbeddingService(db, provider, vectorRepository ?? undefined, entityRepository)` → `await service.initialize()` → `service.registerEntityEventListeners(kgEntityService)`.
  - [ ] 3.2 Confirm `kgEntityService` is the SAME `EntityServiceFacade` instance whose emitter also backs `EntityBatchService` (Story 45.1 Open Question 1) so batch/import paths reach the listener (AC7).

- [ ] **Task 4 — Tests** (AC: 2–7)
  - [ ] 4.1 Create event → asserts `queueEmbeddingGeneration` called with the entity; status transitions `pending → ready` on success.
  - [ ] 4.2 Update with searchable change → regen enqueued; update with only a non-searchable change → NOT enqueued (AC4).
  - [ ] 4.3 Provider unavailable (`isAvailable()` false) → event fires, no enqueue, no throw, CRUD result unaffected (AC5).
  - [ ] 4.4 Handler throws → error caught + logged, emitter/other handlers unaffected (AC6).
  - [ ] 4.5 Integration: create a Contact through the facade and assert the row's `embedding` BLOB + `embedding_status='ready'` land within the worker pool (may need a queue-drain await).

## Dev Notes

### Current implementation state (READ FIRST — this wiring already exists)

Story 45.3 code is present in the branch. Verify against ACs, fill test gaps, do not re-architect.

- **Registration:** `src/services/kg/EntityEmbeddingService.ts:277–309` — `registerEntityEventListeners` subscribes `'created'`/`'updated'` with per-listener try/catch; `'updated'` defensively guards `payload.oldEntity`. Narrow `EntityEventSubscriber` interface at lines 48–50. **AC1/AC6 satisfied.**
- **Handlers:** `src/services/kg/embedding/EntityEventHandlers.ts` — `handleEntityCreated` / `handleEntityUpdated` with the availability/type gate and the `hasSearchableFieldsChanged` short-circuit. `EntityEmbeddingService.handleEntityCreated/Updated` (lines 310–335) dynamic-import these and pass a bound `EmbeddingContext`. **AC2/AC3/AC4/AC5 satisfied.**
- **Composition root:** `src/electron/initialization/intelligence-services.ts:~205–235` — builds provider + service, `await initialize()`, then `entityEmbeddingService.registerEntityEventListeners(kgEntityService)` with the comment "Until this call, every entity create/update event emitted into the void." **AC1 wiring satisfied.**
- **Queue mechanics:** `EntityEmbeddingService` runs `maxConcurrency: 3`, `rateLimitPerSecond: 10`, `maxRetries: 3` with exponential backoff (`RateLimiter` + `EmbeddingQueueHelpers`). Status flips `pending` (before generate) → `ready` (after `storeQueuedEmbedding`) or `failed` (after max retries).
- **`hasSearchableFieldsChanged` + `entityToSearchableText`** live in `src/utils/entityTextUtils.ts`.

Residual work most likely = test coverage for AC4 (no-regen path) and AC7 (batch/import entry points reaching the listener via the shared emitter — the highest-risk latent gap, tied to Story 45.1 Open Question 1).

### Patterns and constraints

- **`await import(...)` lazy handlers.** `EntityEmbeddingService` dynamic-imports the handler + metrics modules to keep the hot path lean. Preserve this — do not hoist to top-level static imports without checking bundle/init cost.
- **Status-before-enqueue seal.** The `'pending'` status is set BEFORE `queueEmbeddingGeneration` so a concurrent `findWithoutEmbeddings` (Story 45.5 backfill) excludes the entity from its next chunk — the idempotency seal (MEMORY: `backfill-idempotency-seal`). Keep this ordering.
- **Silent fallback, never a user-facing error** (NFR-SE2). Provider-down is a `logger.warn`/`debug`, never a toast, never a rejected CRUD `ServiceResult`.
- **Do not block the emit.** Listeners are async but the facade emits via `void emitAsync` — the CRUD IPC response returns before embeddings finish.

### Testing strategy

- Unit-test the pure handlers (`EntityEventHandlers`) with a mock `EmbeddingContext` — cheapest way to pin AC2–AC5.
- For the queue-drain integration test, prefer awaiting `getQueueStats()` reaching empty over fixed `setTimeout` (MEMORY: `single-flight-test-hold-fetch-open` mindset — assert on observable state, not wall-clock).
- Reset native modules appropriately if touching the real Transformers pipeline in integration (MEMORY: `e2e-switches-native-modules`).

### What this story does NOT do

- Does NOT consume the embeddings — that is Story 45.4 (dedup match reason).
- Does NOT backfill existing entities — Story 45.5.
- Does NOT delete the dead `injectEntityEmbeddingService` scaffolding — Story 45.6 (this story only ensures it is not the wiring path).

### Project Structure Notes

Files (already present — verify, do not recreate):

- `src/services/kg/EntityEmbeddingService.ts` (`registerEntityEventListeners`, `handleEntityCreated/Updated`)
- `src/services/kg/embedding/EntityEventHandlers.ts` (pure handlers + `EmbeddingContext`)
- `src/electron/initialization/intelligence-services.ts` (composition-root wiring)
- `src/utils/entityTextUtils.ts` (`hasSearchableFieldsChanged`, `entityToSearchableText`)

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.3: Wire Embedding Generation on Entity Events".
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md` (error matrix, phasing).
- Status vocabulary migration: `src/database/migrations/20251104000000-add-embedding-status.ts` (`none|pending|ready|failed`).
- Story 2.3 (background, no-UI-block embedding) + Story 2.4 (silent fallback): `_bmad-output/implementation-artifacts/2-3-compute-entity-similarity-embeddings.md`, `2-4-ai-provider-fallback-chain.md`.
- MEMORY.md → `backfill-idempotency-seal`, `narrow-handler-service-interfaces`, `as-any-trycatch-zombie-feature` (do not swallow errors into a zombie feature — log them).

## Previous Story Intelligence (Stories 45.1–45.2)

- **45.1 bus:** `onEntityEvent` + post-commit `void emitAsync('created'|'updated', payload)`; `EntityEventPayload = { entity, oldEntity?, metadata?, userId?, timestamp }`; handler isolation via `Promise.allSettled`. The **shared-emitter caveat** (facade + batch must share one emitter) is the load-bearing precondition for AC7.
- **45.2 provider:** `EntityEmbeddingService` takes `IEmbeddingProvider`; `isAvailable()` = `!!provider && !!vectorRepository`; provenance written via `updateEmbeddingFull` (`embeddingModel`/`embeddingVersion`/`embeddingDimensions` + `embedding_generated_at`). This is the write that flips status to `'ready'` here.
- **Status seal ordering** (`pending` before enqueue) established in 45.2's queue helper is reused by 45.5 backfill — keep it stable.

## Open Questions for Architect (resolve before merging the story PR)

1. **Batch/import coverage (AC7).** Confirm CSV bulk import and the Apple/LinkedIn plugin sync paths route through the facade or the shared-emitter batch service — otherwise those entities never get embeddings despite the "additive substrate" claim. Add an integration test that creates via `batchCreate` and asserts an embedding lands.
2. **`~3 seconds` (AC2) under load.** With a 10-rps limiter and 3 workers, a large concurrent create burst can exceed 3s for later items. Confirm the AC is a single-entity expectation, not a batch guarantee.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
