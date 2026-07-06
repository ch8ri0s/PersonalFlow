# Story 45.1: Entity Event Emitter Infrastructure

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer maintaining the Knowledge Graph,
I want entity create/update operations to emit typed lifecycle events,
so that subscribers (the embedding service today; a semantic-search indexer and a suggestion ranker tomorrow) can react to entity lifecycle without every CRUD caller needing explicit knowledge of every consumer.

**Epic context:** Epic 45 ("Semantic Embedding Substrate + Dedup MVP") wires the existing-but-unconnected embedding infrastructure into the entity CRUD path via a typed event bus, then consumes the embeddings as a new `embedding_similar` dedup match reason. Story 45.1 is the **foundation contract**: a typed `EntityEventEmitter` modelled on the existing `RelationshipEventEmitter`, exposed on `EntityServiceFacade` via `onEntityEvent(event, handler)`. Every downstream story (45.3 subscriber wiring, 45.5 backfill) depends on this bus existing and firing post-commit.

**Audience:** Backend only. No renderer changes. This story adds the emit surface; the first real subscriber is wired in Story 45.3.

**Design principle (non-negotiable):** Event-driven, not setter-based. Consumers subscribe via `entityService.onEntityEvent('created', handler)` rather than CRUD code holding direct references to each consumer. Adding a new consumer later means subscribing a handler, not editing `EntityCRUDFacade`/`EntityBatchService`.

## Acceptance Criteria

1. **AC1 — `'created'` emit on single-entity create (post-commit).** When `EntityServiceFacade.createEntity` successfully persists an entity, `EntityEventEmitter` emits `'created'` with an `EntityEventPayload` carrying the persisted entity. The emit happens AFTER a successful result (`result.success && result.data`), never before, and never for a failed/rolled-back create (FR-SE1, FR-SE2). The IPC response is NOT blocked by subscriber work — the emit is fire-and-forget via `void emitAsync(...)` (NFR-SE1).

2. **AC2 — `'updated'` emit carries `{ entity, oldEntity }`.** When `EntityServiceFacade.updateEntity` successfully persists an update, the emitter emits `'updated'` with both the new entity and the pre-update snapshot (`oldEntity`), so subscribers can diff old-vs-new field values and decide whether to react (FR-SE1). The snapshot MUST be fetched BEFORE delegating to the CRUD update, and the emit MUST be triple-guarded (`result.success && result.data && oldEntity`) because `ServiceResult.data` is optional even on success paths.

3. **AC3 — Batch create emits one event per committed entity.** When `EntityBatchService.batchCreate` commits a transaction of N entities, the emitter emits `'created'` exactly once per successfully-committed entity, AFTER the transaction commits (FR-SE1). Zero events are emitted for entities whose row failed inside the transaction, and zero events fire if the whole transaction rolls back (FR-SE2).

4. **AC4 — Subscription API + handler isolation.** `EntityServiceFacade.onEntityEvent(event, handler)` registers a handler that is invoked on every matching emit. Errors thrown (or promises rejected) by one handler do NOT prevent other handlers from running on the same event (FR-SE3). This isolation is provided by `emitAsync`'s `Promise.allSettled` fan-out in the shared `BaseTypedEventEmitter` base class.

5. **AC5 — Mirrors the `RelationshipEventEmitter` pattern.** The emitter API (typed event union, typed payload, `on/once/off`, `emitAsync`, introspection helpers) mirrors `src/services/kg/events/RelationshipEventEmitter.ts`. The concrete `EntityEventEmitter` extends the generalized `BaseTypedEventEmitter<EntityEventType, EntityEventPayload>` rather than duplicating Node `EventEmitter` plumbing.

6. **AC6 — Additive substrate: new CRUD entry points get events for free.** Any future entity CRUD entry point (new bulk-import path, new plugin) that routes through `EntityServiceFacade.createEntity`/`updateEntity` or `EntityBatchService.batchCreate` fires events automatically, with no per-entry-point wiring (NFR-SE6). No breaking change to the `EntityService`/`EntityServiceFacade` public API — `onEntityEvent` is a purely additive method and the emitter is constructor-injected with a default instance so existing callers are unaffected.

7. **AC7 — Typed contract lives in `EntityService.types`.** `EntityEventType` (`'created' | 'updated' | 'deleted'`), `EntityEventPayload`, and `EntityEventHandler` are declared in `src/services/kg/EntityService.types.ts` (so the `EntityService` interface can reference `onEntityEvent` without importing the emitter module) and re-exported from `events/EntityEventEmitter.ts` for backward compatibility. `EntityEventPayload` is exactly `{ entity: Entity; oldEntity?: Entity; metadata?: Record<string, any>; userId?: string; timestamp: Date }`.

## Tasks / Subtasks

- [ ] **Task 1 — Generic typed emitter base** (AC: 4, 5)
  - [ ] 1.1 Add `src/services/kg/events/BaseTypedEventEmitter.ts`: an abstract `BaseTypedEventEmitter<TEventType extends string, TPayload>` extending Node `EventEmitter`, with `emitAsync(event, payload)` that maps listeners → `Promise.allSettled` so one handler's throw/rejection is logged but never blocks siblings. Constructor takes a `logPrefix` for error-log attribution and sets `maxListeners = 50`.
  - [ ] 1.2 Typed `on/once/off/removeAllListeners` overrides + `getRegisteredEvents()` / `getHandlerCount()` introspection helpers (parity with `RelationshipEventEmitter`).

- [ ] **Task 2 — Entity event types + concrete emitter** (AC: 5, 7)
  - [ ] 2.1 In `src/services/kg/EntityService.types.ts`, declare `EntityEventType`, `EntityEventPayload`, `EntityEventHandler = TypedEventHandler<EntityEventPayload>`, and add `onEntityEvent(event, handler): void` to the `EntityService` interface.
  - [ ] 2.2 Create `src/services/kg/events/EntityEventEmitter.ts`: `class EntityEventEmitter extends BaseTypedEventEmitter<EntityEventType, EntityEventPayload>` constructed with `super('entity')`. Re-export the three types from `EntityService.types` for backward compatibility.

- [ ] **Task 3 — Wire emitter into `EntityServiceFacade`** (AC: 1, 2, 6)
  - [ ] 3.1 Constructor-inject `entityEventEmitter: EntityEventEmitter = new EntityEventEmitter()` (default arg keeps every existing construction site working — NFR-SE6 additive).
  - [ ] 3.2 Add `onEntityEvent(event, handler)` delegating to `this.entityEventEmitter.on(...)`.
  - [ ] 3.3 In `createEntity`, after `result.success && result.data`, `void this.entityEventEmitter.emitAsync('created', { entity: result.data, timestamp: new Date() })`.
  - [ ] 3.4 In `updateEntity`, fetch the pre-update snapshot via `getEntity(id)` BEFORE delegating; after `result.success && result.data && oldEntity`, `void ...emitAsync('updated', { entity: result.data, oldEntity, timestamp: new Date() })`.

- [ ] **Task 4 — Wire emitter into `EntityBatchService.batchCreate`** (AC: 3)
  - [ ] 4.1 Constructor-inject the same `EntityEventEmitter` (default instance). NOTE: the facade and the batch service must share ONE emitter instance at the composition root so a subscriber registered via `facade.onEntityEvent` also receives batch-create events — verify the wiring passes the facade's emitter into the batch service (see Open Questions).
  - [ ] 4.2 After the `withTransaction` block commits, loop `result.entities` and `void emitAsync('created', { entity, timestamp: new Date() })` — one emit per committed row, none on rollback.

- [ ] **Task 5 — Unit tests** (AC: 1–7)
  - [ ] 5.1 `BaseTypedEventEmitter` test: one throwing handler + one succeeding handler on the same event → succeeding handler still runs; rejection is logged not thrown.
  - [ ] 5.2 `EntityServiceFacade` test: `createEntity` success emits `'created'` once with the persisted entity; failed create emits nothing; emit does not block the returned promise.
  - [ ] 5.3 `EntityServiceFacade` test: `updateEntity` emits `'updated'` with `oldEntity` = pre-update snapshot; update that returns `success:false` emits nothing.
  - [ ] 5.4 `EntityBatchService` test: `batchCreate` of N valid + M invalid → exactly N `'created'` emits; forced transaction rollback → zero emits.

## Dev Notes

### Current implementation state (READ FIRST — this substrate already exists)

This story's code is already present in the branch. Treat this story as the **contract-of-record + regression guard**: verify each AC holds against the live code, add any missing test coverage, and do NOT re-architect. Files as they stand today:

- `src/services/kg/events/BaseTypedEventEmitter.ts` — the generic base; `emitAsync` at lines 45–72 uses `Promise.allSettled` for handler isolation. **AC4/AC5 already satisfied here.**
- `src/services/kg/events/EntityEventEmitter.ts` (34 lines) — thin subclass `extends BaseTypedEventEmitter<EntityEventType, EntityEventPayload>` via `super('entity')`. Doc-block already reads "Story 45.1 of Epic 45". **AC5/AC7 satisfied.**
- `src/services/kg/EntityService.types.ts:97–117` — `EntityEventType`, `EntityEventPayload` (exact shape in AC7), `EntityEventHandler`, and `onEntityEvent` on the `EntityService` interface. **AC7 satisfied.**
- `src/services/kg/EntityServiceFacade.ts` — `onEntityEvent` at line 84; emitter injected at line 73 with a default instance; `'created'` emit at lines 156–163; `'updated'` emit with pre-fetched `oldEntity` at lines 247–265 (triple-guard present). **AC1/AC2/AC6 satisfied.**
- `src/services/kg/batch/EntityBatchService.ts:108–119` — post-commit loop emitting one `'created'` per `result.entities` row. **AC3 satisfied.**

If verification finds all ACs already met with tests, the story reduces to: confirm the facade and batch service share ONE emitter instance at the composition root (Open Question 1), fill any test gaps, and close. Do not delete or refactor working code.

### Patterns and constraints

- **Fire-and-forget emit (`void`).** Every emit is `void emitAsync(...)` so ML/embedding work in a subscriber never blocks the IPC response (NFR-SE1). Do not `await` emits inside CRUD methods.
- **Post-commit only.** Emits are gated on `result.success && result.data`. Never emit optimistically before the SQL commit (FR-SE2).
- **`ServiceResult` is not a discriminated union.** `result.data` is optional even when `result.success === true` (MEMORY: `service-result-not-discriminated`). Keep the explicit `&& result.data` (and `&& oldEntity` for updates) guards.
- **Naming:** backend snake_case for DB fields, camelCase for TS value objects. `EntityEventPayload` is a TS value object → camelCase (`oldEntity`, not `old_entity`).
- **i18n / accessibility / a11y:** none — no user-facing strings, no renderer.

### Testing strategy

- Pure unit tests, no Electron harness, no IPC. Vitest.
- Assert handler isolation with a deliberately-throwing handler alongside a spy handler.
- Assert batch rollback emits nothing by forcing a failure inside the transaction callback and asserting the emit spy count is 0.

### What this story does NOT do

- Does NOT wire any real subscriber (that is Story 45.3 — `registerEntityEventListeners`).
- Does NOT emit `'deleted'` events for a consumer yet (the type includes `'deleted'` for future use; no deletion emit is required by Epic 45).
- No renderer, no IPC channels, no migrations, no DB writes beyond existing CRUD.

### Project Structure Notes

Files (already present — verify, do not recreate):

- `src/services/kg/events/BaseTypedEventEmitter.ts`
- `src/services/kg/events/EntityEventEmitter.ts`
- `src/services/kg/EntityService.types.ts` (event types + `onEntityEvent`)
- `src/services/kg/EntityServiceFacade.ts` (emitter injection + emits)
- `src/services/kg/batch/EntityBatchService.ts` (batch emits)

Sibling pattern (do NOT modify): `src/services/kg/events/RelationshipEventEmitter.ts`.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.1: Entity Event Emitter Infrastructure" and § "Design Principles" (event-driven, async-by-default).
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.
- Sibling emitter pattern: `src/services/kg/events/RelationshipEventEmitter.ts`.
- CLAUDE.md → "Service Layer" (7-service facade) + "Naming Conventions" (snake_case backend / camelCase value objects).
- MEMORY.md → `service-result-not-discriminated` (guard `result.data` after `success`), `kg-change-broadcast-required` (separate concern — this bus is intra-process, not the renderer `kg:change` broadcast).

## Open Questions for Architect (resolve before merging the story PR)

1. **Shared emitter instance.** For a subscriber registered via `facade.onEntityEvent` to also receive `EntityBatchService.batchCreate` events, the facade and the batch service must share ONE `EntityEventEmitter`. Confirm the composition root passes the facade's emitter into the batch service rather than each defaulting to its own `new EntityEventEmitter()`. If they do not share, batch-created entities silently never reach subscribers (a latent Story 45.3/45.5 bug).
2. **`'deleted'` semantics.** The type union includes `'deleted'`, but no CRUD path emits it. Confirm this is intentionally reserved for a future story and not an omission.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
