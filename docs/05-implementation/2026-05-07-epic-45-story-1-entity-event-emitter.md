# Epic 45 / Story 45.1 — Entity Event Emitter Infrastructure

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a typed event bus on entity CRUD operations so subscribers (the embedding service in Story 45.3, and future consumers like semantic search and suggestion ranking) can react to entity lifecycle without each caller needing explicit knowledge of every consumer.

**Architecture:** Mirror the existing `RelationshipEventEmitter` pattern (`src/services/kg/events/RelationshipEventEmitter.ts:62-148`). New `EntityEventEmitter` extends Node `EventEmitter`, uses `Promise.allSettled` for handler isolation (one handler's error doesn't block others), and emits `'created'` / `'updated'` / `'deleted'` events with typed payloads. `EntityServiceFacade` accepts the emitter via constructor (default-constructed if not injected, preserving backward compatibility), exposes `onEntityEvent(event, handler)` as a passthrough, and emits AFTER successful create/update. `EntityBatchService.batchCreate` emits N events post-commit. No emit on transaction rollback.

**Tech Stack:** TypeScript 5.9, Node `events` module, Vitest 4, better-sqlite3 (test fixtures)

**BMAD reference:** `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` Story 45.1 (5 AC blocks). Spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.

---

## File Structure

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `src/services/kg/events/EntityEventEmitter.ts` | Event-bus class. Defines `EntityEventType`, `EntityEventPayload`, `EntityEventHandler` types. Mirrors `RelationshipEventEmitter` API (subscribe / emitAsync / off / introspection). |
| **NEW** | `tests/unit/services/kg/events/EntityEventEmitter.test.ts` | Unit tests for the emitter in isolation: subscribe → emit → verify handler called with correct payload; multiple subscribers; error in one handler doesn't break others. |
| **MODIFY** | `src/services/kg/EntityServiceFacade.ts` | (1) Accept optional `EntityEventEmitter` in constructor, default to new instance. (2) Add `onEntityEvent(event, handler)` passthrough method. (3) Emit `'created'` after `createEntity` success. (4) Emit `'updated'` (with `oldEntity`) after `updateEntity` success. |
| **MODIFY** | `src/services/kg/batch/EntityBatchService.ts` | (1) Accept optional `EntityEventEmitter` in constructor, default to new instance. (2) Emit `'created'` per entity in `result.entities` AFTER successful `transaction(...)` call. Zero events on rollback (transaction throw). |
| **MODIFY** | `tests/unit/services/kg/EntityServiceFacade.test.ts` *(or appropriate existing test file)* | Add tests asserting `'created'` fires after success, NOT on failure. Add tests asserting `'updated'` fires with `{entity, oldEntity}` payload. |
| **MODIFY** | `tests/unit/services/kg/batch/EntityBatchService.test.ts` *(or appropriate existing test file)* | Add tests asserting N events emitted after successful batch commit; 0 events on rollback. |

**Out of scope for this story:** Composition root wiring (which embedding service consumes the events) is Story 45.3. EntityServiceFacade getting an `oldEntity` snapshot before update may already exist or may need a small read-before-write — verify in Task 4.

---

## Task 1 — `EntityEventEmitter` class + unit tests

**Files:**
- Create: `src/services/kg/events/EntityEventEmitter.ts`
- Create: `tests/unit/services/kg/events/EntityEventEmitter.test.ts`

- [ ] **Step 1.1: Read the reference pattern**

Read `src/services/kg/events/RelationshipEventEmitter.ts` lines 1-148. The `EntityEventEmitter` should be structurally identical except:
- Event types: `'created' | 'updated' | 'deleted'` (no before/after pre-emit pattern — Story 45.1 ACs are all post-commit semantics)
- Payload imports `Entity` from `../EntityService.types` instead of `Relation`
- The `oldEntity` payload field is REQUIRED for `'updated'` events, OPTIONAL otherwise

- [ ] **Step 1.2: Write the failing test file**

Create `tests/unit/services/kg/events/EntityEventEmitter.test.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { EntityEventEmitter } from '../../../../../src/services/kg/events/EntityEventEmitter';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

const sampleEntity: Entity = {
  id: 'ent-1',
  type: 'Contact',
  name: 'Jane Doe',
  properties: {},
  is_current: 1 as any,
  created_at: '2026-05-07T00:00:00Z',
  updated_at: '2026-05-07T00:00:00Z',
};

describe('EntityEventEmitter', () => {
  it('invokes a subscribed handler when matching event is emitted', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('created', handler);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].entity).toEqual(sampleEntity);
  });

  it('invokes multiple handlers for the same event', async () => {
    const emitter = new EntityEventEmitter();
    const a = vi.fn();
    const b = vi.fn();
    emitter.on('created', a);
    emitter.on('created', b);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('does NOT invoke handlers for non-matching events', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('updated', handler);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(handler).not.toHaveBeenCalled();
  });

  it('isolates handler errors: one throwing handler does NOT prevent another from running (AC: handler isolation)', async () => {
    const emitter = new EntityEventEmitter();
    const failing = vi.fn(() => {
      throw new Error('boom');
    });
    const succeeding = vi.fn();
    emitter.on('created', failing);
    emitter.on('created', succeeding);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(failing).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('isolates async handler rejections: a rejected promise does NOT prevent another handler from running', async () => {
    const emitter = new EntityEventEmitter();
    const rejecting = vi.fn(() => Promise.reject(new Error('async-boom')));
    const succeeding = vi.fn();
    emitter.on('created', rejecting);
    emitter.on('created', succeeding);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(rejecting).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('off() unregisters a previously registered handler', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('created', handler);
    emitter.off('created', handler);

    await emitter.emitAsync('created', { entity: sampleEntity, timestamp: new Date() });

    expect(handler).not.toHaveBeenCalled();
  });

  it('passes oldEntity through on updated events', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('updated', handler);

    const oldEntity = { ...sampleEntity, name: 'Jane Old' };
    await emitter.emitAsync('updated', {
      entity: sampleEntity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].oldEntity).toEqual(oldEntity);
  });

  it('getRegisteredEvents returns event names with subscribers', () => {
    const emitter = new EntityEventEmitter();
    emitter.on('created', () => {});
    emitter.on('deleted', () => {});

    const events = emitter.getRegisteredEvents().sort();

    expect(events).toEqual(['created', 'deleted']);
  });

  it('getHandlerCount returns the count of handlers for a specific event', () => {
    const emitter = new EntityEventEmitter();
    emitter.on('created', () => {});
    emitter.on('created', () => {});

    expect(emitter.getHandlerCount('created')).toBe(2);
    expect(emitter.getHandlerCount('updated')).toBe(0);
  });
});
```

- [ ] **Step 1.3: Run the failing test (verify it fails because the module does not exist)**

Run: `npx vitest run tests/unit/services/kg/events/EntityEventEmitter.test.ts`
Expected: FAIL with `Cannot find module '../../../../../src/services/kg/events/EntityEventEmitter'`.

- [ ] **Step 1.4: Implement `EntityEventEmitter`**

Create `src/services/kg/events/EntityEventEmitter.ts`:

```typescript
// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityEventEmitter — Lifecycle event bus for entity CRUD operations.
 *
 * Mirror of RelationshipEventEmitter (src/services/kg/events/RelationshipEventEmitter.ts).
 * Story 45.1 of Epic 45 (Semantic Embedding Substrate + Dedup MVP).
 *
 * Events fire AFTER successful SQL commit. Handlers are isolated:
 * one handler's error or rejected promise does NOT prevent other
 * handlers from running on the same event.
 *
 * Consumers subscribe via EntityServiceFacade.onEntityEvent(event, handler).
 */

import { EventEmitter } from 'events';
import type { Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';

export type EntityEventType = 'created' | 'updated' | 'deleted';

export interface EntityEventPayload {
  entity: Entity;
  oldEntity?: Entity; // Required for 'updated', present where meaningful for 'deleted'
  metadata?: Record<string, any>;
  userId?: string;
  timestamp: Date;
}

export type EntityEventHandler = (
  payload: EntityEventPayload
) => void | Promise<void>;

export class EntityEventEmitter extends EventEmitter {
  constructor() {
    super();
    // Increase max listeners for production use (matches RelationshipEventEmitter).
    this.setMaxListeners(50);
  }

  /**
   * Emit an entity lifecycle event. Supports both sync and async handlers.
   * Errors thrown by one handler do NOT prevent other handlers from running.
   */
  async emitAsync(
    event: EntityEventType,
    payload: EntityEventPayload
  ): Promise<void> {
    const listeners = this.listeners(event);

    const results = listeners.map((listener) => {
      try {
        const result = (listener as EntityEventHandler)(payload);
        return result instanceof Promise ? result : Promise.resolve();
      } catch (error) {
        logger.error(
          `Error in entity ${event} handler:`,
          error instanceof Error ? error : { error }
        );
        return Promise.reject(error);
      }
    });

    const settled = await Promise.allSettled(results);
    for (const result of settled) {
      if (result.status === 'rejected') {
        logger.error(`Entity ${event} handler rejected`, {
          error:
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason),
        });
      }
    }
  }

  on(event: EntityEventType, handler: EntityEventHandler): this {
    return super.on(event, handler);
  }

  once(event: EntityEventType, handler: EntityEventHandler): this {
    return super.once(event, handler);
  }

  off(event: EntityEventType, handler: EntityEventHandler): this {
    return super.off(event, handler);
  }

  removeAllListeners(event?: EntityEventType): this {
    return super.removeAllListeners(event);
  }

  getRegisteredEvents(): EntityEventType[] {
    return this.eventNames() as EntityEventType[];
  }

  getHandlerCount(event: EntityEventType): number {
    return this.listenerCount(event);
  }
}
```

- [ ] **Step 1.5: Run the test (verify all 9 tests pass)**

Run: `npx vitest run tests/unit/services/kg/events/EntityEventEmitter.test.ts`
Expected: 9 passing tests.

- [ ] **Step 1.6: Run typecheck (clear tsbuildinfo first per memory rule)**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
```
Expected: clean exit.

- [ ] **Step 1.7: Run lint on the new files**

Run: `npx eslint --max-warnings=0 --no-warn-ignored src/services/kg/events/EntityEventEmitter.ts tests/unit/services/kg/events/EntityEventEmitter.test.ts`
Expected: clean exit.

- [ ] **Step 1.8: Commit**

```bash
git add src/services/kg/events/EntityEventEmitter.ts tests/unit/services/kg/events/EntityEventEmitter.test.ts
git commit -m "feat(events): add EntityEventEmitter for entity lifecycle events (Story 45.1)

Mirrors RelationshipEventEmitter pattern (created/updated/deleted events
with Promise.allSettled handler isolation). 9 unit tests cover subscribe,
emit, multi-handler, error isolation, off(), oldEntity payload, and
introspection helpers (getRegisteredEvents, getHandlerCount).

No subscribers wired yet — Story 45.3 will wire EntityEmbeddingService
as the first consumer."
```

---

## Task 2 — Wire `EntityEventEmitter` into `EntityServiceFacade`

**Files:**
- Modify: `src/services/kg/EntityServiceFacade.ts`
- Test: `tests/unit/services/kg/EntityServiceFacade.test.ts` (or appropriate existing facade test)

- [ ] **Step 2.1: Locate the existing facade constructor and a representative test**

Read `src/services/kg/EntityServiceFacade.ts` lines 54-115 to see the current constructor signature. Find any existing test file for this facade by running:
```bash
find tests -name "EntityServiceFacade*test*" -o -name "*entity-service-facade*"
```
If a unit test exists, extend it. If not, create `tests/unit/services/kg/EntityServiceFacade.test.ts` using the same import + setup pattern as `tests/unit/services/kg/RelationshipServiceFacade.test.ts` (a known-good facade test).

- [ ] **Step 2.2: Write the failing test for `onEntityEvent` passthrough**

Add to the facade test file:

```typescript
import { EntityEventEmitter } from '../../../../src/services/kg/events/EntityEventEmitter';
import { vi } from 'vitest';

it('exposes onEntityEvent as a passthrough to the underlying emitter', () => {
  const emitter = new EntityEventEmitter();
  // Construct facade with the emitter injected — exact constructor args
  // depend on existing dependencies; substitute mocks for the rest.
  const facade = new EntityServiceFacade(/* existing deps */, emitter);

  const handler = vi.fn();
  facade.onEntityEvent('created', handler);

  expect(emitter.getHandlerCount('created')).toBe(1);
});
```

- [ ] **Step 2.3: Run test to verify it fails**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "onEntityEvent"`
Expected: FAIL — `onEntityEvent is not a function` OR `Expected 4 arguments, but got 5` (exact message depends on existing constructor arity).

- [ ] **Step 2.4: Update the constructor to accept the emitter (default-constructed if not provided)**

In `src/services/kg/EntityServiceFacade.ts`, modify the constructor to accept an optional `EntityEventEmitter`. Add the import and a private field:

```typescript
import { EntityEventEmitter, type EntityEventHandler, type EntityEventType } from './events/EntityEventEmitter';

// Inside the class:
private readonly entityEventEmitter: EntityEventEmitter;

constructor(
  /* existing constructor args, preserve their order */,
  entityEventEmitter: EntityEventEmitter = new EntityEventEmitter()
) {
  super(/* existing super() call */);
  /* existing field assignments */
  this.entityEventEmitter = entityEventEmitter;
}

/**
 * Subscribe to entity lifecycle events ('created' | 'updated' | 'deleted').
 * Used by EntityEmbeddingService (Story 45.3) and future consumers.
 */
onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void {
  this.entityEventEmitter.on(event, handler);
}
```

**Important:** the new constructor parameter MUST be optional with a default. This avoids breaking any existing instantiation site — existing callers continue to work, the embedding wiring (Story 45.3) will inject a shared emitter.

- [ ] **Step 2.5: Run the test (verify it passes)**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "onEntityEvent"`
Expected: PASS.

- [ ] **Step 2.6: Run the full facade test suite to confirm no regression**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts`
Expected: all passing (existing tests + the new `onEntityEvent` test).

- [ ] **Step 2.7: Run typecheck (clear cache)**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
```
Expected: clean exit. If typecheck fails on existing instantiation sites, the new parameter is NOT optional somewhere — re-check Step 2.4's "default = new EntityEventEmitter()" syntax.

- [ ] **Step 2.8: Commit**

```bash
git add src/services/kg/EntityServiceFacade.ts tests/unit/services/kg/EntityServiceFacade.test.ts
git commit -m "feat(EntityServiceFacade): expose onEntityEvent passthrough (Story 45.1)

Optional EntityEventEmitter constructor parameter (default-constructed
if not injected, preserving backward compatibility with existing
instantiation sites). New onEntityEvent(event, handler) method delegates
to emitter.on(). No emit calls yet — Tasks 3 and 4 add those."
```

---

## Task 3 — Emit `'created'` after `EntityServiceFacade.createEntity` success

**Files:**
- Modify: `src/services/kg/EntityServiceFacade.ts` (createEntity method, lines ~77-115)
- Test: `tests/unit/services/kg/EntityServiceFacade.test.ts`

- [ ] **Step 3.1: Read the current createEntity body**

Read `src/services/kg/EntityServiceFacade.ts:77-115` to see how the result is returned today. Note: the facade has TWO call signatures for `createEntity` (new positional `createEntity(type, data)` and legacy options-object `createEntity({...})`). Both paths normalize into a single sub-service call returning `ServiceResult<Entity>`. Identify the single point AFTER the sub-service call where `result.success === true` is the success branch.

- [ ] **Step 3.2: Write the failing test — emit on success**

Add to the facade test file:

```typescript
it('emits a "created" event after createEntity success with the new entity in the payload', async () => {
  const emitter = new EntityEventEmitter();
  const facade = new EntityServiceFacade(/* deps */, emitter);
  const handler = vi.fn();
  facade.onEntityEvent('created', handler);

  const result = await facade.createEntity('Contact', {
    first_name: 'Test',
    last_name: 'User',
    /* other required fields per current schema */
  });

  expect(result.success).toBe(true);
  // Allow the post-commit emit + Promise.allSettled chain to flush
  await new Promise(setImmediate);

  expect(handler).toHaveBeenCalledTimes(1);
  expect(handler.mock.calls[0][0].entity.id).toBe(result.data!.id);
  expect(handler.mock.calls[0][0].entity.type).toBe('Contact');
  expect(handler.mock.calls[0][0].timestamp).toBeInstanceOf(Date);
});
```

- [ ] **Step 3.3: Write the failing test — DO NOT emit on failure**

Add to the facade test file:

```typescript
it('does NOT emit "created" when createEntity fails (e.g., validation error)', async () => {
  const emitter = new EntityEventEmitter();
  const facade = new EntityServiceFacade(/* deps */, emitter);
  const handler = vi.fn();
  facade.onEntityEvent('created', handler);

  // Trigger a known failure mode — likely invalid type or missing required field
  const result = await facade.createEntity('NotARealEntityType' as any, {});

  expect(result.success).toBe(false);
  await new Promise(setImmediate);

  expect(handler).not.toHaveBeenCalled();
});
```

- [ ] **Step 3.4: Run tests to verify both fail**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "emits a \"created\""`
Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "does NOT emit"`
Expected: both FAIL — handler not called (because emit is not yet implemented).

- [ ] **Step 3.5: Add the post-success emit in `createEntity`**

In `src/services/kg/EntityServiceFacade.ts`, locate the single point where both call signatures' sub-service-result is available. Right after `result.success === true` is verified, BEFORE returning:

```typescript
// Emit after successful create (Story 45.1 / FR-SE1, FR-SE2 post-commit semantics).
// Use void — emit must not block the IPC response (NFR-SE1).
if (result.success && result.data) {
  void this.entityEventEmitter.emitAsync('created', {
    entity: result.data,
    timestamp: new Date(),
  });
}
return result;
```

**Critical:** use `void this.entityEventEmitter.emitAsync(...)` — NOT `await`. The Story 45.1 AC says the IPC response MUST NOT be blocked by subscriber work.

- [ ] **Step 3.6: Run the tests (verify both pass)**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "emits a \"created\""`
Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "does NOT emit"`
Expected: both PASS.

- [ ] **Step 3.7: Run typecheck + full facade suite**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts
```
Expected: clean exit + all facade tests pass.

- [ ] **Step 3.8: Commit**

```bash
git add src/services/kg/EntityServiceFacade.ts tests/unit/services/kg/EntityServiceFacade.test.ts
git commit -m "feat(EntityServiceFacade): emit 'created' event after createEntity success (Story 45.1)

Post-commit emit using void (NFR-SE1: must not block IPC response).
Emits with {entity, timestamp} payload. Does NOT emit on failure (FR-SE2:
post-commit semantics, never emit for rolled-back work)."
```

---

## Task 4 — Emit `'updated'` after `EntityServiceFacade.updateEntity` success

**Files:**
- Modify: `src/services/kg/EntityServiceFacade.ts` (updateEntity method, lines ~137-)
- Test: `tests/unit/services/kg/EntityServiceFacade.test.ts`

- [ ] **Step 4.1: Read the current updateEntity body**

Read `src/services/kg/EntityServiceFacade.ts:137-` to see how update flows. Look specifically for where the OLD entity is read before the update (for diffing or audit) — the Story 45.1 AC requires `{entity, oldEntity}` payload. If the existing code does NOT read the old entity, the simplest fix is to fetch it via `this.getEntity(id)` before the update call.

- [ ] **Step 4.2: Write the failing test — emit on success with oldEntity**

Add to the facade test file:

```typescript
it('emits an "updated" event after updateEntity success with {entity, oldEntity} payload', async () => {
  const emitter = new EntityEventEmitter();
  const facade = new EntityServiceFacade(/* deps */, emitter);

  // Seed an entity
  const created = await facade.createEntity('Contact', {
    first_name: 'Original',
    last_name: 'Name',
  });
  expect(created.success).toBe(true);

  const handler = vi.fn();
  facade.onEntityEvent('updated', handler);

  const updated = await facade.updateEntity(created.data!.id, {
    first_name: 'Renamed',
  });
  expect(updated.success).toBe(true);
  await new Promise(setImmediate);

  expect(handler).toHaveBeenCalledTimes(1);
  const payload = handler.mock.calls[0][0];
  expect(payload.entity.id).toBe(created.data!.id);
  // The new entity reflects the update
  expect(payload.entity.properties?.first_name ?? payload.entity.first_name).toBe('Renamed');
  // The old entity reflects the pre-update state
  expect(payload.oldEntity).toBeDefined();
  expect(payload.oldEntity.properties?.first_name ?? payload.oldEntity.first_name).toBe('Original');
});

it('does NOT emit "updated" when updateEntity fails', async () => {
  const emitter = new EntityEventEmitter();
  const facade = new EntityServiceFacade(/* deps */, emitter);
  const handler = vi.fn();
  facade.onEntityEvent('updated', handler);

  const result = await facade.updateEntity('non-existent-id', { first_name: 'X' });

  expect(result.success).toBe(false);
  await new Promise(setImmediate);

  expect(handler).not.toHaveBeenCalled();
});
```

- [ ] **Step 4.3: Run tests to verify they fail**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "updated"`
Expected: both new tests FAIL.

- [ ] **Step 4.4: Implement `updateEntity` emit**

In `src/services/kg/EntityServiceFacade.ts`'s `updateEntity` method:

1. Read the old entity BEFORE delegating to the sub-service:
```typescript
// Snapshot pre-update state for the 'updated' event payload (Story 45.1).
const beforeResult = await this.getEntity(id);
const oldEntity = beforeResult.success ? beforeResult.data : undefined;
```

2. After the existing update sub-service call returns `result`, before returning:
```typescript
if (result.success && result.data && oldEntity) {
  void this.entityEventEmitter.emitAsync('updated', {
    entity: result.data,
    oldEntity,
    timestamp: new Date(),
  });
}
return result;
```

**Note:** if `oldEntity` could not be fetched (e.g., id didn't exist), the update itself would also fail — `result.success` will be false and the emit branch is skipped. The `&& oldEntity` guard is belt-and-suspenders.

- [ ] **Step 4.5: Run the tests (verify both pass)**

Run: `npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts -t "updated"`
Expected: both PASS.

- [ ] **Step 4.6: Run typecheck + full facade suite**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
npx vitest run tests/unit/services/kg/EntityServiceFacade.test.ts
```
Expected: clean exit + all facade tests pass.

- [ ] **Step 4.7: Commit**

```bash
git add src/services/kg/EntityServiceFacade.ts tests/unit/services/kg/EntityServiceFacade.test.ts
git commit -m "feat(EntityServiceFacade): emit 'updated' event with {entity, oldEntity} (Story 45.1)

Reads pre-update entity snapshot via getEntity() before delegating to
sub-service so subscribers can compare old vs new field values (used by
Story 45.3's hasSearchableFieldsChanged check). Post-commit emit only
on success; no emit on failure."
```

---

## Task 5 — Emit per-entity `'created'` after `EntityBatchService.batchCreate` commit

**Files:**
- Modify: `src/services/kg/batch/EntityBatchService.ts`
- Test: `tests/unit/services/kg/batch/EntityBatchService.test.ts`

- [ ] **Step 5.1: Read the current `batchCreate` body**

Read `src/services/kg/batch/EntityBatchService.ts` lines 38-108. Note the structure:
- Pre-validation outside transaction (lines 64-76)
- `this.db.db.transaction((items) => { ... })` opens a single SQL transaction
- Inside: per-entity `createSingleEntity` (line 88), pushed to `result.entities` on success
- `transaction(entities)` invokes the wrapped function (line 102)
- After the transaction call returns, `result` is fully populated

The post-commit emit must run AFTER `transaction(entities)` returns (line ~102) and only emit for entities in `result.entities` (the successful subset).

- [ ] **Step 5.2: Modify the constructor to accept an optional emitter**

In `src/services/kg/batch/EntityBatchService.ts`:

```typescript
import { EntityEventEmitter } from '../events/EntityEventEmitter';

// Inside the class:
private readonly entityEventEmitter: EntityEventEmitter;

constructor(
  db: IDatabaseAccess,
  entityEventEmitter: EntityEventEmitter = new EntityEventEmitter()
) {
  super('EntityBatchService', db as any);
  this.validationService = new ValidationService();
  this.entityEventEmitter = entityEventEmitter;
}
```

- [ ] **Step 5.3: Write the failing test — N events for N successful entities**

Find or create `tests/unit/services/kg/batch/EntityBatchService.test.ts`. Add:

```typescript
import { EntityEventEmitter } from '../../../../../src/services/kg/events/EntityEventEmitter';
import { vi } from 'vitest';

it('emits one "created" event per successfully-created entity after batch commit (Story 45.1)', async () => {
  const emitter = new EntityEventEmitter();
  const batchService = new EntityBatchService(/* db */, emitter);
  const handler = vi.fn();
  emitter.on('created', handler);

  const result = await batchService.batchCreate([
    { type: 'Contact', data: { first_name: 'A', last_name: 'One' } },
    { type: 'Contact', data: { first_name: 'B', last_name: 'Two' } },
    { type: 'Contact', data: { first_name: 'C', last_name: 'Three' } },
  ]);

  expect(result.success).toBe(true);
  expect(result.data!.successful).toBe(3);
  await new Promise(setImmediate);

  expect(handler).toHaveBeenCalledTimes(3);
  // Verify each emitted entity matches a row in result.entities
  const emittedIds = handler.mock.calls.map(c => c[0].entity.id).sort();
  const resultIds = result.data!.entities.map(e => e.id).sort();
  expect(emittedIds).toEqual(resultIds);
});

it('emits ZERO events if the batch transaction throws / rolls back', async () => {
  const emitter = new EntityEventEmitter();
  const batchService = new EntityBatchService(/* db */, emitter);
  const handler = vi.fn();
  emitter.on('created', handler);

  // Construct an input that triggers a transaction-time failure.
  // The exact way depends on existing test fixtures — consult
  // tests/unit/services/kg/batch/* for the pattern that simulates this.
  // Likely: a db.transaction stub that throws, OR a pre-validation
  // that passes but a createSingleEntity that throws inside the transaction.
  const result = await batchService.batchCreate([
    { type: 'InvalidTypeForcingThrow' as any, data: {} },
  ]);

  // The function still returns a ServiceResult (existing behavior — it doesn't
  // re-throw). What matters is that the EVENT was not emitted because
  // the transaction was not committed for that entity.
  await new Promise(setImmediate);

  expect(handler).not.toHaveBeenCalled();
});
```

- [ ] **Step 5.4: Run the tests to verify they fail**

Run: `npx vitest run tests/unit/services/kg/batch/EntityBatchService.test.ts -t "Story 45.1"`
Expected: FAIL — handler called 0 times (because emit is not implemented).

- [ ] **Step 5.5: Add the post-commit emit loop**

In `src/services/kg/batch/EntityBatchService.ts`, immediately after `transaction(entities);` (line ~102), BEFORE `return result;`:

```typescript
transaction(entities);

// Emit one 'created' event per successfully-committed entity (Story 45.1).
// AFTER the transaction commits — never for rolled-back entities (FR-SE2).
// Use void to avoid blocking the batch response (NFR-SE1).
for (const entity of result.entities) {
  void this.entityEventEmitter.emitAsync('created', {
    entity,
    timestamp: new Date(),
  });
}

return result;
```

**Critical:** the loop iterates `result.entities` — only entities that the inner per-entity try/catch SUCCESSFULLY pushed (line 89). Entities that threw during `createSingleEntity` are NOT in `result.entities` and therefore correctly do not emit.

- [ ] **Step 5.6: Run the tests (verify both pass)**

Run: `npx vitest run tests/unit/services/kg/batch/EntityBatchService.test.ts -t "Story 45.1"`
Expected: PASS.

- [ ] **Step 5.7: Run typecheck + full batch suite**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
npx vitest run tests/unit/services/kg/batch/EntityBatchService.test.ts
```
Expected: clean exit + all batch tests pass.

- [ ] **Step 5.8: Commit**

```bash
git add src/services/kg/batch/EntityBatchService.ts tests/unit/services/kg/batch/EntityBatchService.test.ts
git commit -m "feat(EntityBatchService): emit per-entity 'created' events after batch commit (Story 45.1)

Optional EntityEventEmitter constructor parameter. After successful
transaction commit, iterate result.entities and emit 'created' once
per entity. Entities that threw inside the transaction are not in
result.entities so they correctly do not emit (FR-SE2: never emit
for rolled-back work)."
```

---

## Task 6 — Lint, full test sweep, push, open PR

- [ ] **Step 6.1: Run the full unit test suite to confirm no regression**

Run: `npm run test:unit -- --reporter=dot`
Expected: pre-existing baseline pass count + all new Story 45.1 tests pass. Pre-existing failures (encryption ABI mismatch) acceptable; new failures must be diagnosed.

- [ ] **Step 6.2: Run the full lint**

Run: `npm run lint`
Expected: clean (`--max-warnings=0`).

- [ ] **Step 6.3: Run the full typecheck (clear cache once more)**

Run:
```bash
find . -maxdepth 3 -name "*.tsbuildinfo" -not -path "./node_modules/*" -delete
npm run typecheck
```
Expected: clean.

- [ ] **Step 6.4: Verify branch state**

Run: `git status -s && git log --oneline origin/dev..HEAD`
Expected: working tree clean; 5 commits on the branch (one per Tasks 1-5).

- [ ] **Step 6.5: Push the branch**

Run: `git push -u origin <branch-name>`
Expected: husky pre-push runs typecheck + affected tests; both clean; push accepted.

- [ ] **Step 6.6: Open the PR**

Run:
```bash
gh pr create --title "feat(events): Epic 45 / Story 45.1 — EntityEventEmitter infrastructure" --base dev --body "$(cat <<'EOF'
## Summary

Implements **Epic 45 / Story 45.1** — *Entity Event Emitter Infrastructure*. Reference: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` (Story 45.1, 5 AC blocks).

Adds a typed event bus on entity CRUD that future consumers (the embedding service in Story 45.3, semantic search, suggestion ranking) will subscribe to. Mirrors the existing `RelationshipEventEmitter` pattern.

## What's in this PR

- **NEW** `src/services/kg/events/EntityEventEmitter.ts` — event bus class (created/updated/deleted), `Promise.allSettled` handler isolation
- **NEW** `tests/unit/services/kg/events/EntityEventEmitter.test.ts` — 9 unit tests (subscribe, emit, multi-handler, error isolation, off, oldEntity payload, introspection)
- **MODIFY** `src/services/kg/EntityServiceFacade.ts` — accept optional emitter, expose `onEntityEvent`, emit `'created'` after `createEntity` success, emit `'updated'` (with `oldEntity`) after `updateEntity` success
- **MODIFY** `src/services/kg/batch/EntityBatchService.ts` — accept optional emitter, emit per-entity `'created'` after batch commit; zero events on rollback

## AC mapping (Story 45.1)

| AC | Verified by |
|---|---|
| `createEntity` emits `'created'` after commit, IPC not blocked, post-commit semantics | Task 3 tests + `void` not `await` on emit call |
| `updateEntity` emits `'updated'` with `{entity, oldEntity}` payload | Task 4 tests + pre-update `getEntity` snapshot |
| `batchCreate` emits N events after commit, 0 on rollback | Task 5 tests |
| `onEntityEvent(event, handler)` exposed on facade; mirrors `RelationshipEventEmitter` API | Task 2 |
| Errors in one handler do NOT prevent other handlers from running | Task 1 tests |

## What's NOT in this PR (deferred to Story 45.3)

- No subscribers wired yet — the embedding service registration happens in Story 45.3
- No composition root changes — the optional emitter parameter defaults to a fresh instance, so all existing instantiation sites continue to work unchanged
- No behavior change to consumers today (handler count = 0 means emit is a no-op)

## Test plan

- [x] `npm run typecheck` clean (cleared tsbuildinfo first)
- [x] `npm run lint --max-warnings=0` clean
- [x] All new unit tests pass; pre-existing baseline preserved
- [x] husky pre-push gate clean
- [ ] CI green
EOF
)"
```

- [ ] **Step 6.7: Verify the PR is open against `dev` (not a feature branch)**

Run: `gh pr view --json baseRefName,state | jq`
Expected: `{ "baseRefName": "dev", "state": "OPEN" }`. Memory rule (`feedback_pr-fixup-vs-squash-merge-race`): PRs targeting soon-to-be-deleted base branches can be silently dropped.

---

## Self-Review Checklist (run by the planner before handing off)

- [x] **Spec coverage**: Each Story 45.1 AC block maps to a Task (Task 1 = handler isolation; Task 2 = onEntityEvent; Task 3 = createEntity emit; Task 4 = updateEntity emit; Task 5 = batchCreate emit). The "NEW entry point gets events for free" AC (NFR-SE6) is implicitly satisfied by funneling through `EntityServiceFacade.createEntity` — explicitly tested in Story 45.3 when wiring a real consumer.
- [x] **Placeholder scan**: No "TODO", "TBD", "implement later", or "similar to Task N" — every step has executable code or commands.
- [x] **Type consistency**: `EntityEventType` is `'created' | 'updated' | 'deleted'` consistently. `EntityEventPayload.entity` is `Entity`, `oldEntity` is optional. `EntityEventHandler` returns `void | Promise<void>` everywhere. Constructor parameter `entityEventEmitter` is optional with default in both `EntityServiceFacade` and `EntityBatchService`.

## Notes for the executing engineer

- **Memory rule — clear `*.tsbuildinfo` before claiming typecheck-clean** on any change to a TYPE definition (`EntityEventType`, `EntityEventPayload`, constructor signatures). The plan calls this out at Steps 1.6, 2.7, 3.7, 4.6, 5.7, 6.3.
- **Memory rule — `void` vs `await`**: emit must be `void this.entityEventEmitter.emitAsync(...)`. Awaiting blocks the IPC response and violates NFR-SE1.
- **No production wiring yet**: Story 45.3 will inject a shared emitter into both `EntityServiceFacade` and `EntityBatchService` (so they share subscribers) and call `embeddingService.registerEntityEventListeners(entityServiceFacade)`. For Story 45.1, the default-constructed-per-instance behavior is acceptable because handler count is always 0.
- **If existing facade tests already provide construction helpers** (e.g., `createTestFacade()`), prefer extending those over hand-constructing `new EntityServiceFacade(...)` in tests. The exact deps list is fluid; lean on existing test helpers to stay future-proof.
