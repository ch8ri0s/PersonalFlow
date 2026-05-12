# Epic 45 / Story 45.3 — Wire Embedding Generation on Entity Events

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect Story 45.1 (entity event emitter) to Story 45.2 (`IEmbeddingProvider`) by registering `EntityEmbeddingService` as a listener on `EntityServiceFacade` events at the composition root — and fix a payload-shape bug + drop an `any` that Stories 45.1/45.2 left behind.

**Architecture:** One narrow integration point. `EntityServiceFacade.onEntityEvent('created' | 'updated', handler)` already exists (Story 45.1). `EntityEmbeddingService.registerEntityEventListeners(...)` already exists (pre-Epic 45 holdover). This story (a) corrects the `'created'` handler's payload destructuring (it was treating the `EntityEventPayload` envelope as a raw `Entity`), (b) replaces the `entityService: any` parameter with a narrow `EntityEventSubscriber` interface so future drift trips the compiler, and (c) calls `embeddingService.registerEntityEventListeners(kgEntityService)` once at the composition root in `intelligence-services.ts`.

**Tech Stack:** TypeScript 5.9, Vitest 4, better-sqlite3, Electron 41 main process. No new deps.

---

## Context for the implementer

You are implementing the integration step of a 6-story epic. Stories 45.1 and 45.2 already merged to `dev`:

- **Story 45.1** added `EntityEventEmitter` and emit calls in `EntityServiceFacade.createEntity`/`updateEntity` and `EntityBatchService.batchCreate`. Public API: `EntityServiceFacade.onEntityEvent(event, handler)`. Payload shape: `EntityEventPayload = { entity: Entity; oldEntity?: Entity; metadata?: Record<string, any>; userId?: string; timestamp: Date }`.
- **Story 45.2** added `IEmbeddingProvider` + `TransformersEmbeddingProvider` and rewired `EntityEmbeddingService` to consume the provider. The composition root in `src/electron/initialization/intelligence-services.ts` constructs both `kgEntityService` (passed in via `dependencies`) and `entityEmbeddingService` (constructed locally) — they sit side-by-side but never speak.

**The reason Story 45.3 is small but load-bearing:** until you call `registerEntityEventListeners`, every entity create/update fires events into the void and `EntityEmbeddingService.queueEmbeddingGeneration` is never called from production code paths. After this story, the first user-driven contact creation will produce the very first end-to-end embedding write — `entities.embedding` BLOB populated, `embedding_status='ready'`, all the metadata columns from Story 45.2's migration filled in.

**Bug discovered during planning** (do NOT just wire and ship — fix this too):

`src/services/kg/EntityEmbeddingService.ts` around line 349 currently reads:

```typescript
registerEntityEventListeners(entityService: any): void {
  entityService.onEntityEvent('created', async (entity: Entity) => {  // ← WRONG SHAPE
    try {
      await this.handleEntityCreated(entity);
    } catch (error) { ... }
  });
  entityService.onEntityEvent(
    'updated',
    async (event: { entity: Entity; oldEntity: Entity }) => {  // ← right shape, wrong type completeness
      try {
        await this.handleEntityUpdated(event.entity, event.oldEntity);
      } catch (error) { ... }
    }
  );
}
```

But `EntityServiceFacade` emits `{entity, timestamp}` for `'created'` and `{entity, oldEntity, timestamp}` for `'updated'` (see `EntityServiceFacade.ts:128-132` and `EntityServiceFacade.ts:212-216`). The `'created'` handler treats the whole envelope as the `Entity`, so `entity.id` is `undefined`, `entity.type` is `undefined`, and `handleEntityCreated` no-ops because `shouldGenerateEmbedding(undefined)` returns false. **`any` typing made this invisible to the compiler** — exactly the "as-any + try/catch creates zombie features" pattern.

Your fix uses the canonical types from `EntityEventEmitter.ts` (`EntityEventPayload`, `EntityEventHandler`, `EntityEventType`) so TypeScript catches any future shape drift.

---

## File Structure

| Status | File | Purpose |
|---|---|---|
| **EDIT** | `src/services/kg/EntityEmbeddingService.ts` | Add narrow `EntityEventSubscriber` interface; fix `registerEntityEventListeners` to take it; correct `'created'` payload destructuring. |
| **EDIT** | `src/electron/initialization/intelligence-services.ts` | After both `kgEntityService` and `entityEmbeddingService` are initialized, call `entityEmbeddingService.registerEntityEventListeners(kgEntityService)`. Add log line. |
| **CREATE** | `tests/integration/embedding/entity-create-emits-embedding.test.ts` | End-to-end: real `EntityServiceFacade` + real `EntityEventEmitter` + real `EntityEmbeddingService` + **mock `IEmbeddingProvider`** returning a deterministic `Float32Array(384)` + real SQLite. Create a Contact via the facade → drain queue → assert `entities.embedding IS NOT NULL`, `embedding_status = 'ready'`, metadata columns populated. |
| **EDIT** | `tests/unit/services/kg/EntityEmbeddingService.test.ts` (only if it touches `registerEntityEventListeners`) | Update any test that previously passed a raw `Entity` to a `'created'` handler — it now must pass an `EntityEventPayload`. If no such test exists, leave file untouched. |

**Out of scope (do NOT touch):**
- `EntityServiceFacade` emit shapes (correct as-is).
- `EntityEventEmitter` / `BaseTypedEventEmitter` (correct as-is).
- `handleEntityCreated` / `handleEntityUpdated` private methods (their internal contract — taking unwrapped `Entity` — stays the same; only the listener wrapper changes).
- Embedding queue / worker logic.
- Story 45.4 (dedup `embedding_similar`), 45.5 (backfill), 45.6 (dead-stub cleanup) — separate stories.

---

## Tasks

### Task 1: Add narrow subscriber interface + fix listener payload shape

**Files:**
- Modify: `src/services/kg/EntityEmbeddingService.ts:349-378` (the `registerEntityEventListeners` method)
- Modify: `src/services/kg/EntityEmbeddingService.ts:1-20` (imports — add canonical event types)

- [ ] **Step 1: Read the current method**

```bash
grep -n 'registerEntityEventListeners\|EntityEventPayload\|EntityEventType\|EntityEventHandler' src/services/kg/EntityEmbeddingService.ts
```

Confirm the current shape matches the bug described in the Context section.

- [ ] **Step 2: Add a failing unit test that exposes the bug**

Append to (or create the `describe` block in) `tests/unit/services/kg/EntityEmbeddingService.test.ts`:

```typescript
import { EntityEventEmitter } from '../../../../src/services/kg/events/EntityEventEmitter';

describe('registerEntityEventListeners — payload shape', () => {
  it('passes the unwrapped Entity to handleEntityCreated when emitter sends an EntityEventPayload', async () => {
    // Build a minimal facade-like stub that owns a real EntityEventEmitter
    const emitter = new EntityEventEmitter();
    const fakeFacade = {
      onEntityEvent: emitter.on.bind(emitter),
    };

    // Spy on the private handler via a subclass that exposes the call
    const captured: Array<{ id: string | undefined; type: string | undefined }> = [];
    class SpyService extends EntityEmbeddingService {
      protected async handleEntityCreated(entity: { id: string; type: string }) {
        captured.push({ id: entity?.id, type: entity?.type });
      }
    }

    const svc = new SpyService(/* db */ undefined as any);
    svc.registerEntityEventListeners(fakeFacade);

    await emitter.emitAsync('created', {
      entity: { id: 'ent-1', type: 'Contact', name: 'Alice' } as any,
      timestamp: new Date(),
    });

    expect(captured).toEqual([{ id: 'ent-1', type: 'Contact' }]);
  });
});
```

Note: `handleEntityCreated` is currently `private`. The subclass spy works only if you bump it to `protected` (do that as part of Step 3). If you prefer a less invasive test, use `vi.spyOn` on the prototype after constructing the instance — both approaches are valid. Choose whichever matches the existing test style in this file.

- [ ] **Step 3: Run the test — verify it fails for the right reason**

```bash
cd /Users/olivier/Projects/PersonalFlow/.worktrees/epic-45-story-3-impl
npx vitest run tests/unit/services/kg/EntityEmbeddingService.test.ts -t 'registerEntityEventListeners'
```

Expected: `captured` is `[{ id: undefined, type: undefined }]` because the current handler passes the whole envelope to `handleEntityCreated` and `envelope.id` / `envelope.type` are `undefined`.

- [ ] **Step 4: Implement the fix — narrow interface + correct destructuring**

Add to the import block at the top of `src/services/kg/EntityEmbeddingService.ts`:

```typescript
import {
  type EntityEventPayload,
  type EntityEventType,
  type EntityEventHandler,
} from './events/EntityEventEmitter';
```

Add this interface declaration near the top of the file, right above the `EntityEmbeddingService` class declaration:

```typescript
/**
 * Minimal subscriber surface that EntityEmbeddingService needs from
 * EntityServiceFacade. Narrow-by-design so a future emit-shape change
 * trips the compiler at the call site instead of silently zombie-ing
 * the listener.
 */
export interface EntityEventSubscriber {
  onEntityEvent(event: EntityEventType, handler: EntityEventHandler): void;
}
```

Replace the existing `registerEntityEventListeners` method body with:

```typescript
registerEntityEventListeners(entityService: EntityEventSubscriber): void {
  entityService.onEntityEvent('created', async (payload: EntityEventPayload) => {
    try {
      await this.handleEntityCreated(payload.entity);
    } catch (error) {
      logger.error('Error handling entity created event for embedding', {
        entityId: payload.entity?.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
  entityService.onEntityEvent('updated', async (payload: EntityEventPayload) => {
    try {
      if (!payload.oldEntity) {
        // updateEntity always emits oldEntity; this branch is defensive only.
        return;
      }
      await this.handleEntityUpdated(payload.entity, payload.oldEntity);
    } catch (error) {
      logger.error('Error handling entity updated event for embedding', {
        entityId: payload.entity?.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });
  logger.info('EntityEmbeddingService registered as event listener', {
    events: ['entity:created', 'entity:updated'],
  });
}
```

If you used the `protected` subclass approach in Step 2, change the visibility of `handleEntityCreated` (and only that method) from `private` to `protected`. `handleEntityUpdated` can stay `private` — the spy only needs `handleEntityCreated`.

- [ ] **Step 5: Run the test — verify it passes**

```bash
npx vitest run tests/unit/services/kg/EntityEmbeddingService.test.ts -t 'registerEntityEventListeners'
```

Expected: PASS. `captured` is `[{ id: 'ent-1', type: 'Contact' }]`.

- [ ] **Step 6: Run all existing EntityEmbeddingService unit tests**

```bash
npx vitest run tests/unit/services/kg/EntityEmbeddingService.test.ts
```

Expected: All previously-passing tests still pass.

- [ ] **Step 7: Typecheck**

```bash
find . -maxdepth 3 -name '*.tsbuildinfo' -delete
npx tsc --noEmit -p tsconfig.json 2>&1 | tail -20
```

Expected: zero errors.

- [ ] **Step 8: Commit**

```bash
git add src/services/kg/EntityEmbeddingService.ts tests/unit/services/kg/EntityEmbeddingService.test.ts
git commit -m "$(cat <<'EOF'
fix(embeddings): correct EntityEmbeddingService 'created' listener payload shape (Story 45.3 prep)

EntityServiceFacade.createEntity emits an EntityEventPayload envelope
{entity, timestamp} but registerEntityEventListeners typed the handler
as (entity: Entity) and passed the envelope to handleEntityCreated as
if it were the unwrapped Entity. Result: every 'created' event silently
no-ops because shouldGenerateEmbedding(undefined.type) returns false —
the "as-any + try/catch creates zombie features" pattern.

Replace `entityService: any` with a narrow EntityEventSubscriber
interface that uses the canonical EntityEventHandler/EntityEventPayload
types from EntityEventEmitter. Future emit-shape drift now trips the
compiler at the registration site instead of silently degrading the
feature at runtime.

Test exposes the bug via a real EntityEventEmitter + a fake facade
binding emitter.on. Subclass spy on protected handleEntityCreated
captures the unwrapped entity to assert shape.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Wire registration at the composition root

**Files:**
- Modify: `src/electron/initialization/intelligence-services.ts:151-167` (the EntityEmbeddingService block)

- [ ] **Step 1: Read the current composition root block**

```bash
sed -n '148,170p' src/electron/initialization/intelligence-services.ts
```

Confirm `kgEntityService` (from `dependencies`) and `entityEmbeddingService` (constructed locally) are both in scope after `await entityEmbeddingService.initialize();`.

- [ ] **Step 2: Add the registration call**

After the existing `await entityEmbeddingService.initialize();` line and its log, before the IntelligenceServiceFacade construction, insert:

```typescript
  // Story 45.3 — wire EntityEmbeddingService as a listener on EntityServiceFacade
  // events. This is the single integration point that activates the
  // event → queue → provider → embedding-write pipeline (Stories 45.1 + 45.2).
  // Until this call, every entity create/update emits into the void.
  entityEmbeddingService.registerEntityEventListeners(kgEntityService);
  logger.info(
    'EntityEmbeddingService subscribed to EntityServiceFacade events (created, updated)'
  );
```

`kgEntityService` is typed `EntityService` (an alias for `EntityServiceFacade`). It implements `EntityEventSubscriber` because `EntityServiceFacade.onEntityEvent(event, handler)` already exists (Story 45.1). No cast needed.

- [ ] **Step 3: Typecheck**

```bash
find . -maxdepth 3 -name '*.tsbuildinfo' -delete
npx tsc --noEmit -p tsconfig.json 2>&1 | tail -20
```

Expected: zero errors. If TS complains that `EntityService` lacks `onEntityEvent`, the alias in `EntityServiceFacade.ts` may need `EntityService = EntityServiceFacade` instead of a hand-maintained interface. Check the existing alias before introducing changes — memory rule "Alias facade types, don't duplicate them" applies.

- [ ] **Step 4: Run intelligence-services-related tests if any**

```bash
npx vitest run tests/unit/electron/initialization/ 2>&1 | tail -20
```

Expected: pass (or "No test files found" — that's fine; integration test in Task 3 is the real coverage).

- [ ] **Step 5: Commit**

```bash
git add src/electron/initialization/intelligence-services.ts
git commit -m "$(cat <<'EOF'
feat(embeddings): wire EntityEmbeddingService to EntityServiceFacade events at composition root (Story 45.3)

Single-line integration that activates the event → queue → provider →
embedding-write pipeline established by Stories 45.1 and 45.2. Until
this call, entity create/update events emitted into the void and the
embedding queue was never fed from production paths.

Story 45.1 + 45.2 + 45.3 together close Story 2.3's AC: Contact and
Company entities now receive 384-dim MiniLM embeddings written to
entities.embedding BLOB with embedding_status='ready' on background
worker completion.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Integration test — create-Contact → embedding-written

**Files:**
- Create: `tests/integration/embedding/entity-create-emits-embedding.test.ts`

This test exercises the full pipeline with a **mock `IEmbeddingProvider`** (no real model load). It uses real SQLite, real `EntityServiceFacade`, real `EntityEventEmitter`, real `EntityEmbeddingService`. It is the canonical proof that Story 45.3 works.

- [ ] **Step 1: Check for an existing integration-test helper**

```bash
ls tests/integration/embedding/ 2>/dev/null
ls tests/integration/ 2>/dev/null | head -10
grep -rn 'beforeEach.*Database\|setupTestDatabase' tests/integration/ 2>/dev/null | head -5
```

If `tests/integration/embedding/` doesn't exist, create it. Look for a shared in-memory or temp-file SQLite setup in `tests/integration/` and reuse it. If nothing matches, the test sets up its own better-sqlite3 in-memory database with the required migrations applied (`20251104` for `embedding_status`, `20260508120000` for the metadata columns from Story 45.2).

- [ ] **Step 2: Write the test**

```typescript
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import { EntityEmbeddingService } from '../../../src/services/kg/EntityEmbeddingService';
import type { IEmbeddingProvider } from '../../../src/services/kg/embedding/providers/IEmbeddingProvider';
// Adjust the imports below to match the real DI shape your repo uses for
// constructing EntityServiceFacade in tests. The pattern: minimal real
// dependencies; mock only the embedding provider.
import { applyMigrations } from '../../helpers/applyMigrations';  // if exists; otherwise inline
import { buildTestEntityServiceFacade } from '../../helpers/testFactories';  // if exists; otherwise inline

class MockEmbeddingProvider implements IEmbeddingProvider {
  readonly dimensions = 384;
  readonly modelId = 'mock-mini-lm-l6-v2';
  readonly modelVersion = '0.0.0-test';
  isAvailable() {
    return true;
  }
  async generateEmbedding(_text: string): Promise<Float32Array> {
    // deterministic non-zero vector so the BLOB is non-empty and detectable
    const v = new Float32Array(this.dimensions);
    for (let i = 0; i < this.dimensions; i++) v[i] = (i % 7) / 10;
    return v;
  }
}

describe('Story 45.3 — entity create triggers embedding write end-to-end', () => {
  let db: Database.Database;
  let facade: EntityServiceFacade;
  let embeddingService: EntityEmbeddingService;
  let provider: MockEmbeddingProvider;

  beforeEach(async () => {
    db = new Database(':memory:');
    await applyMigrations(db);  // applies all production migrations including 20260508120000
    provider = new MockEmbeddingProvider();
    embeddingService = new EntityEmbeddingService(
      db as any /* IDatabaseAccess shim — match what other integration tests use */,
      provider,
      /* vectorRepository */ undefined,
      /* entityRepository */ undefined  // wire real one if your factory exposes it
    );
    await embeddingService.initialize();
    facade = buildTestEntityServiceFacade(db, embeddingService);
    embeddingService.registerEntityEventListeners(facade);
  });

  afterEach(() => {
    db.close();
  });

  it('writes embedding BLOB and metadata columns when a Contact is created', async () => {
    const result = await facade.createEntity({
      type: 'Contact',
      name: 'Story 45.3 Test Contact',
      properties: { firstName: 'Story', lastName: '45-3' },
    });
    expect(result.success).toBe(true);
    const id = result.data!.id;

    // Drain the embedding queue. Use the service's own drain helper if it
    // exposes one (queueStats / awaitDrained); otherwise poll for ≤2s.
    await waitFor(
      () => {
        const row = db
          .prepare(
            'SELECT embedding, embedding_status, embedding_model, embedding_version, embedding_dimensions FROM entities WHERE id = ?'
          )
          .get(id) as any;
        return row?.embedding != null && row.embedding_status === 'ready';
      },
      { timeoutMs: 2000, intervalMs: 25 }
    );

    const row = db
      .prepare(
        'SELECT embedding, embedding_status, embedding_model, embedding_version, embedding_dimensions FROM entities WHERE id = ?'
      )
      .get(id) as any;

    expect(row.embedding).toBeInstanceOf(Buffer);
    expect((row.embedding as Buffer).byteLength).toBe(384 * 4); // Float32 = 4 bytes
    expect(row.embedding_status).toBe('ready');
    expect(row.embedding_model).toBe('mock-mini-lm-l6-v2');
    expect(row.embedding_version).toBe('0.0.0-test');
    expect(row.embedding_dimensions).toBe(384);
  });
});

async function waitFor(
  predicate: () => boolean,
  { timeoutMs, intervalMs }: { timeoutMs: number; intervalMs: number }
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`waitFor: predicate did not become true within ${timeoutMs}ms`);
}
```

**About the helpers**: `applyMigrations` and `buildTestEntityServiceFacade` are aspirational — if they exist in the repo, use them; if not, inline equivalents. Search first:

```bash
grep -rn 'applyMigrations\|buildTestEntityServiceFacade\|setupTestEntityFacade' tests/ 2>/dev/null | head -10
```

The test must use the real `EntityServiceFacade` constructor. If that constructor demands more than a `db`, an `EntityValidation`, and an `EntityEventEmitter`, mirror what unit tests in `tests/unit/services/kg/` already do for facade construction. Keep mocks minimal — only `IEmbeddingProvider`.

- [ ] **Step 3: Verify the test fails when the listener is NOT registered**

Temporarily comment out `embeddingService.registerEntityEventListeners(facade);` in `beforeEach` and run:

```bash
npx vitest run tests/integration/embedding/entity-create-emits-embedding.test.ts
```

Expected: FAIL with "waitFor: predicate did not become true within 2000ms" — proves the test actually exercises the integration (not green-by-accident).

- [ ] **Step 4: Restore the registration call and verify it passes**

```bash
npx vitest run tests/integration/embedding/entity-create-emits-embedding.test.ts
```

Expected: PASS. If this is the first integration test in `tests/integration/embedding/`, also confirm Vitest picks it up — the directory must match the project's `vitest.config.ts` `include` glob. Memory rule: "Vitest named-project includes" — tests under a brand-new directory are silently skipped until the matching project's include glob is extended. Check:

```bash
grep -n 'include\|integration' vitest.config.ts vitest.*.config.ts 2>/dev/null
```

If the integration project's `include` doesn't already cover `tests/integration/embedding/**/*.test.ts`, extend it (one-line config change) and re-run.

- [ ] **Step 5: Typecheck and lint**

```bash
find . -maxdepth 3 -name '*.tsbuildinfo' -delete
npx tsc --noEmit -p tsconfig.json 2>&1 | tail -10
npx eslint --max-warnings=0 src tests/integration/embedding 2>&1 | tail -10
```

Expected: zero errors / zero warnings.

- [ ] **Step 6: Commit**

```bash
git add tests/integration/embedding/entity-create-emits-embedding.test.ts vitest.config.ts vitest.*.config.ts 2>/dev/null
git commit -m "$(cat <<'EOF'
test(embeddings): add end-to-end integration test for Story 45.3

Real EntityServiceFacade + real EntityEventEmitter + real
EntityEmbeddingService + MockEmbeddingProvider + in-memory SQLite.
Verifies that creating a Contact via facade.createEntity triggers
the event listener, drains the queue, and writes both the embedding
BLOB and all four Story 45.2 metadata columns.

Negative-control verified by commenting out registerEntityEventListeners
during development — without the wiring the test fails with the
expected timeout, proving it actually exercises the integration.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Final verification + push

- [ ] **Step 1: Full typecheck**

```bash
find . -maxdepth 3 -name '*.tsbuildinfo' -delete
npx tsc --noEmit -p tsconfig.json
```

Expected: zero errors.

- [ ] **Step 2: Full lint**

```bash
npx eslint --max-warnings=0 src tests
```

Expected: zero warnings.

- [ ] **Step 3: Run affected unit + integration tests**

```bash
npx vitest run tests/unit/services/kg/EntityEmbeddingService.test.ts tests/integration/embedding/
```

Expected: all pass.

- [ ] **Step 4: Verify branch and push**

```bash
git branch --show-current
git log --oneline origin/dev..HEAD
git push -u origin feature/epic-45-story-3-wire-events
```

Memory rule: "Re-check git branch before each commit" — confirm branch is `feature/epic-45-story-3-wire-events` before pushing.

- [ ] **Step 5: Report status**

Report DONE with:
- Files changed (3-4 files)
- Test results (unit + integration counts)
- Commits pushed (commit SHAs in `origin/dev..HEAD`)

If any step blocks: report BLOCKED with the exact error and the step number.
If a finding emerges that's out of Story 45.3 scope (e.g., the EntityService alias drift mentioned in Task 2 Step 3): report DONE_WITH_CONCERNS — note the finding without expanding scope.

---

## Self-review (controller-side, after subagent reports DONE)

1. **Spec coverage:** All three Story 45.3 deliverables present? (a) payload bug fixed (b) `any` removed via narrow interface (c) composition root wired (d) integration test passes.
2. **No placeholders:** Every step contains real code or real commands. No "implement X" / "TBD" / "similar to Task N".
3. **Type consistency:** `EntityEventSubscriber` interface uses canonical `EntityEventType` and `EntityEventHandler` from `EntityEventEmitter.ts` — no parallel definitions.
4. **Memory-rule adherence:**
   - "Re-check git branch before each commit" — implementer does it in Task 4.
   - "tsc incremental cache hides errors" — `*.tsbuildinfo` deleted before each typecheck.
   - "as-any + try/catch creates zombie features" — fixed by replacing `any` with `EntityEventSubscriber`.
   - "Vitest named-project includes" — checked in Task 3 Step 4.
   - "Narrow handler-service interfaces" — exactly the pattern this story uses for the new `EntityEventSubscriber`.
5. **Scope discipline:** Stories 45.4/45.5/45.6 untouched. No "while I'm here" cleanups. Dead code from Story A4.3.x stays for Story 45.6.
