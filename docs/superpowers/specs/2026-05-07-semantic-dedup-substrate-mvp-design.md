# Epic 45 — Semantic Embedding Substrate + Dedup MVP

**Date**: 2026-05-07
**Status**: Design approved (brainstormed via superpowers brainstorming skill); awaiting Epic 45 file authoring (Phase 0a)
**Scope**: Wire the existing-but-unconnected embedding infrastructure into entity CRUD via an event bus, add a typed `IEmbeddingProvider` abstraction, and use the resulting embeddings in dedup as a new `embedding_similar` match reason. Substrate is provider-agnostic to support future Ollama-embeddings, semantic search (Epic 03 / Story 3.2), and suggestion ranking (Epic 11) without rework.

---

## 1. BMAD alignment

Per the project's BMAD convention (one-file-per-epic, see `_bmad-output/planning-artifacts/epics/index.md`), this is a **new Epic 45 — Semantic Embedding Substrate + Dedup MVP** (next number after `epic-44-linkedin-profile-tab.md`). It does NOT modify the closed/validated Epics 02 or 04 — instead it depends on their already-specified capabilities and extends them.

### 1.1 Dependencies + relationships

| Existing epic / story | What it specifies | Relationship to Epic 45 |
|---|---|---|
| **Epic 02 / Story 2.3** — *Compute Entity Similarity Embeddings* | 384-dim MiniLM, BLOB storage, `embedding_status = 'complete'` marking, regen on key-field updates | Epic 45 **implements** these ACs — Story 2.3 specified the *what*, Epic 45 specifies the *how* via event-driven triggers + provider abstraction. Capability previously had no wiring. |
| **Epic 02 / Story 2.4** — *AI Provider Fallback Chain* | Ollama-primary + Transformers.js-fallback with silent fallback semantics | Epic 45 **lays the typed `IEmbeddingProvider` interface** that makes the embedding-side fallback chain explicit and extensible. MVP ships only `TransformersEmbeddingProvider`; Ollama provider is a future epic. |
| **Epic 04 / Story 4.1** — *AI-Powered Duplicate Detection* | Match-reason + confidence-score on duplicates; 30s scan ceiling for 1,000 entities | Epic 45 **populates the `embedding_similar` match reason** that Story 4.1 declared but never implemented (`case 'embedding_similar': break;` at `DuplicateScanService.ts:318`; weight 0.8 already at `duplicateMatchStrategies.ts:101`). |
| **Appendix A / Story A4.3** — source hygiene | Removal of legacy stubs and example scaffolding from production paths | Epic 45 **completes** by deleting the dead `injectEntityEmbeddingService` setter and `EmbeddingCoordinator` stub (Story 45.6). |

Epic 45 frontmatter (for the future `epic-45-semantic-embedding-substrate.md` file):

```yaml
---
epicNumber: 45
title: 'Semantic Embedding Substrate + Dedup MVP'
status: 'draft'
dependencies:
  - 2  # Local AI Infrastructure — Stories 2.3, 2.4 substrate
  - 4  # Duplicate Detection & Merge — Story 4.1 consumer
relatedEpics:
  - 3  # Search & Discovery — Story 3.2 future consumer of substrate
  - 11 # Relationship Intelligence — future consumer
sourceFile: 'authored 2026-05-07 from architectural audit + brainstorming session'
authoredAt: '2026-05-07'
---
```

### 1.2 Epic 45 stories (full Given/When/Then text in §11; epic file authored in Phase 0a)

| Story | Title | PR phase |
|---|---|---|
| **45.1** | Entity Event Emitter Infrastructure | Phase 1 |
| **45.2** | IEmbeddingProvider Interface + Transformers Adapter | Phase 2 (part 1) |
| **45.3** | Wire Embedding Generation on Entity Events | Phase 2 (part 2) |
| **45.4** | Populate `embedding_similar` Match Reason in Dedup | Phase 3 |
| **45.5** | Backfill Embeddings for Existing Entities on App Start | Phase 4 |
| **45.6** | Remove Dead Embedding-Coordinator Stubs | Phase 5 |

## 2. Context & motivation

### 2.1 Today's broken state

The Epic A3 audit (2026-05-06/07) verified five layers of dead code in the embedding pipeline:

1. `case 'embedding_similar': break;` at `src/services/kg/workflows/DuplicateScanService.ts:318` — empty switch case
2. `embedding_similar: 0.8` weight declared at `src/services/kg/workflows/duplicateMatchStrategies.ts:101` but no code populates the reason
3. `EntityEmbeddingService` (483 LOC, real implementation with queue + workers + rate limiter) — instantiated, never receives entity events
4. `setEntityEmbeddingService` defensive `typeof === 'function'` check at `src/electron/serviceManager.ts:220` — silent no-op (method doesn't exist anywhere on `EntityServiceFacade`)
5. `EmbeddingCoordinator` at `src/electron/services/EmbeddingCoordinator.ts` — stub whose methods just log "delegating to KG IntelligenceService" and return; the only consumer (`initializeEmbeddings` in `main/index.ts`) was deleted in Epic A3c

`TransformersService` (MiniLM-L6-v2 ONNX, 384-dim), `SqliteVecRepository`, `entities.embedding` BLOB column, and `EntityRepository.updateEmbedding` SQL all exist but are unreachable from any production code path.

### 2.2 Product framing

The user's framing during brainstorming was **strategic differentiator** — embeddings as shared substrate for the AI-powered CRM pitch, not just a one-off dedup feature. Future consumers (semantic search per Story 3.2, suggestion ranking per Epic 11) will subscribe to the same event bus and use the same `IEmbeddingProvider` abstraction.

### 2.3 Driver decisions captured during brainstorming

| Question | Decision | Maps to AC |
|---|---|---|
| Why now | Strategic-differentiator | Story 2.3 narrative: *"so that semantic search and duplicate detection can work accurately"* |
| Spec scope | Substrate + dedup MVP as first proof-of-value consumer | Story 4.1 (consumer of Story 2.3 substrate) |
| When to compute | Queued async via existing `EntityEmbeddingService` queue/workers/rate-limiter | Story 2.3 AC: *"processing happens in the background without blocking UI"* |
| Entity types | Contact + Company | Story 2.3: *"a new entity is created or modified"* — embeddable types per `shouldGenerateEmbedding` |
| Dedup integration | Additive `embedding_similar` match reason on existing fuzzy candidate pairs | Story 4.1 AC: *"the match reason is recorded (similar name, same email, etc.)"* |
| Backfill | Background backfill on first launch | Story 45.5 |
| Wiring | Event emitter on `EntityServiceFacade` (mirror `RelationshipEventEmitter`) | Story 45.1 + 45.3 |
| Apple Silicon acceleration | CPU MVP, design substrate around typed `IEmbeddingProvider` interface | Story 2.4 AC: *"the system automatically falls back to Transformers.js"* |

## 3. Architecture

```
                       ┌─────────────────────────────┐
   create/update ───►  │  EntityCrudService          │
                       │  (existing)                 │
                       └────────────┬────────────────┘
                                    │ emit('created', entity)
                                    │ emit('updated', {entity, oldEntity})
                                    ▼
                       ┌─────────────────────────────┐
                       │  EntityEventEmitter [NEW]   │
                       │  (mirrors RelationshipEvent │
                       │   Emitter pattern)          │
                       └────────────┬────────────────┘
                                    │ on('created'|'updated')
                                    ▼
              ┌────────────────────────────────────────┐
              │  EntityEmbeddingService                │
              │  (existing, takes IEmbeddingProvider)  │
              │  ├─ shouldGenerateEmbedding(type)      │
              │  ├─ queueEmbeddingGeneration           │
              │  ├─ 3 workers + rate limiter (10/sec)  │
              │  └─ generateAndStoreEmbedding          │
              └────────────────┬───────────────────────┘
                               ▼
              ┌────────────────────────────────────────┐
              │  IEmbeddingProvider [NEW interface]    │
              │  ├─ TransformersEmbeddingProvider      │
              │  │  (MVP — wraps TransformersService)  │
              │  └─ OllamaEmbeddingProvider            │
              │     (future spec — Metal-accelerated)  │
              └────────────────┬───────────────────────┘
                               ▼
              ┌─────────────────────────────────────┐
              │  EntityRepository.updateEmbedding   │
              │  → entities.embedding (BLOB)        │
              │  → entities.embedding_model         │
              │  → entities.embedding_version       │
              │  → entities.embedding_status        │
              │     ('complete' per Story 2.3 AC)   │
              └─────────────────────────────────────┘

   Dedup pass (post-import / scheduled / manual):
   ContactDeduplicationStrategy ──► reads embeddings via SqliteVecRepository
                                ──► cosine sim on candidate pairs
                                ──► populates `embedding_similar` MatchReason
                                ──► DuplicateScanService case fires (no longer no-op)
```

## 4. Components

| Status | File | Change |
|---|---|---|
| **NEW** | `src/services/kg/events/EntityEventEmitter.ts` | Mirror of `RelationshipEventEmitter`. Emits `created` / `updated` / `deleted`. ~80 LOC. |
| **NEW** | `src/services/kg/embedding/providers/IEmbeddingProvider.ts` | Provider-agnostic interface: `isAvailable()`, `generateEmbedding(text)`, `dimensions`, `modelId`, `modelVersion`. ~15 LOC. |
| **NEW** | `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts` | Adapter wrapping existing `TransformersService`. ~30 LOC. |
| **NEW** | `src/services/kg/embedding/EmbeddingBackfillService.ts` | Scans Contact/Company entities lacking embeddings on app start, enqueues via existing `EntityEmbeddingService.queueEmbeddingGeneration`. ~80 LOC. |
| **EXTEND** | `src/services/kg/crud/EntityCrudService.ts` | After successful create/update, call `eventEmitter.emit(...)`. ~10 LOC delta. |
| **EXTEND** | `src/services/kg/batch/EntityBatchService.ts` | After successful transaction commit, loop and emit `created` per entity in `result.entities`. ~5 LOC delta. |
| **EXTEND** | `src/services/kg/EntityServiceFacade.ts` | Expose `onEntityEvent(event, handler)` delegating to emitter. ~10 LOC delta. |
| **EXTEND** | `src/services/kg/EntityEmbeddingService.ts` | Constructor accepts `IEmbeddingProvider` instead of `TransformersService`. Internal calls swap to provider methods. ~20 LOC delta. |
| **EXTEND** | `src/electron/initialization/intelligence-services.ts` | Build `TransformersEmbeddingProvider(transformersService)`, pass to `EntityEmbeddingService` constructor. After init, call `embeddingService.registerEntityEventListeners(entityService)`. ~10 LOC delta. |
| **EXTEND** | `src/services/kg/workflows/duplicateMatchStrategies.ts` | Add `checkEmbeddingSimilar(c1, c2, vectorRepo, reasons)`. Populates `embedding_similar` reason when cosine ≥ `COSINE_THRESHOLD` (default 0.85). ~40 LOC delta. |
| **EXTEND** | `src/services/kg/workflows/DuplicateScanService.ts:318` | Replace `case 'embedding_similar': break;` with real call to `checkEmbeddingSimilar`. ~5 LOC delta. |
| **DELETE** | `src/electron/serviceManager.ts:215-227` | Dead `injectEntityEmbeddingService` + `setEntityEmbeddingService` typeof check (replaced by event subscription). ~12 LOC. |
| **DELETE** | `src/electron/services/EmbeddingCoordinator.ts` | Stub becomes orphan after backfill service replaces its purpose. Cleanup PR. ~76 LOC. |
| **DELETE** | `tests/unit/electron/services/EmbeddingCoordinator.test.ts` | Theater contract test (mocks the module entirely). ~207 LOC. |

## 5. Data flow

### 5.1 Happy-path contact creation

```
1. UI saves contact → kg:workflow:createContact → ContactCreationWorkflow.createContact
2. → entityService.createEntity(contactData)
3. EntityCrudService.createEntity:
     a. INSERT entity row (no embedding yet)
     b. Returns ServiceResult<Entity>
     c. AFTER success: eventEmitter.emit('created', entity)            ← NEW
4. EntityEmbeddingService.handleEntityCreated subscriber fires:
     a. shouldGenerateEmbedding('Contact') → true
     b. queueEmbeddingGeneration({entityId, text})
     c. Returns immediately — IPC response NOT blocked
5. User sees contact saved (latency: same as today)
6. Background worker (within 1-3s):
     a. RateLimiter.acquire()
     b. provider.generateEmbedding(text) → Float32Array(384)
     c. entityRepository.updateEmbedding(id, Buffer)
     d. updateEmbeddingStatus(id, 'complete')   -- per Story 2.3 AC
7. Embedding now available for dedup queries
```

### 5.2 Dedup pass with semantic match

```
1. Triggered by post-import / scheduled scan / manual review
2. DeduplicationService → blocks candidates → ComparisonService.compareEntities
3. For each candidate pair (c1, c2):
     a. checkEmailExactMatch       → reasons[]
     b. checkNameFuzzyMatch        → reasons[]
     c. checkPhoneMatch            → reasons[]
     d. checkEmbeddingSimilar(c1, c2, vectorRepo, reasons)            ← NEW
        - Fetch both embeddings via SqliteVecRepository
        - If either missing → skip (no reason added; don't block)
        - Compute cosine similarity (or use vec_distance_l2)
        - If sim ≥ COSINE_THRESHOLD (default 0.85):
          reasons.push({ type: 'embedding_similar', score: 0.8 * sim })
4. duplicateMatchStrategies.computeConfidence(reasons) → weighted sum
5. If confidence ≥ DUPLICATE_THRESHOLD → DuplicateSuggestion created
6. UI displays suggestion with all reasons (including 'Semantic similarity: X%')
```

### 5.3 Backfill on app start

```
1. App ready → services initialized → EntityEmbeddingService instantiated
2. EmbeddingBackfillService.start():
     a. SELECT id, type FROM entities
        WHERE type IN ('Contact','Company')
        AND embedding IS NULL
        AND (embedding_status IS NULL OR embedding_status NOT IN ('failed'))
        AND is_current = 1
        ORDER BY created_at DESC  -- recent first
     b. For each row in chunks of 100:
          getEntity(id) → enqueue via embeddingService.queueEmbeddingGeneration
          await sleep(50ms) -- yield to other I/O
     c. Log progress every 50 entities
     d. On completion: log final count
3. Idempotency:
     - 'embedding_status' column managed by EntityEmbeddingService
     - Backfill skips entities with status='pending' or 'complete'
     - Failed entities NOT auto-retried (avoid infinite retry on broken model)
4. Cancellation:
     - On shutdown: EntityEmbeddingService.pauseQueue() drains naturally
     - Next launch: backfill resumes (skips 'complete' entities)
```

## 6. Wiring map — every contact-creation entry point funnels through one chokepoint

| Entry point | Path | Per-entity event fires? |
|---|---|---|
| Manual save (UI) | `kg:workflow:createContact` → `ContactCreationWorkflow.createContact` → `entityService.createEntity` | ✅ Free |
| CSV bulk import | `bulkImportHandlers` → `batchCreateContacts` per-row loop → `kgContactWorkflowService.createContact` per row → `entityService.createEntity` | ✅ Free, one event per row |
| LinkedIn extension | Local HTTP → `linkedinHandlers` → `kgContactWorkflowService.createContact` (per `contactCRUDHandlers.ts:245`) → `entityService.createEntity` | ✅ Free |
| Apple Contacts plugin | `MacContactsChangeService` / `AppleContactsImportSync` → direct `deps.entityService.createEntity('Contact', ...)` | ✅ Free (plugin uses same facade) |
| `EntityServiceFacade.batchCreate` (tags, observations, non-Contact bulk) | Wraps in-transaction loop calling private `createSingleEntity` — **bypasses public `createEntity`** | ❌ **Patched: post-commit emit loop in `EntityBatchService.batchCreate`** |

## 7. High-volume bulk-import handling

5,000-contact CSV import = 5,000 enqueues. With existing 3 workers @ 10/sec rate limit, drain time ≈ 8 minutes. **Strategy: accept-and-surface.**

- Import declares "complete" when SQL writes finish; embedding-progress runs separately
- MVP just logs progress (`'Embedding backfill: 1,247 / 5,000'`)
- Dedup runs immediately with partial coverage; later runs catch more
- UI progress badge deferred to follow-up UX polish PR

## 8. Error handling

| Failure | Detection | Behavior | User impact |
|---|---|---|---|
| Provider fails to init (bad ABI, missing model, low memory) | `IEmbeddingProvider.isAvailable()` returns false | All `queueEmbeddingGeneration` become silent no-ops with one warn log on first call. Dedup falls back to fuzzy-only with warn log. | Feature degrades silently — contact-create still works. (Story 2.4 silent-fallback semantics) |
| Single embedding generation throws | Existing retry logic in `EntityEmbeddingService` (3 attempts, exponential backoff) | After 3 failures: `updateEmbeddingStatus(id, 'failed')`. Entity excluded from `embedding_similar` reason. Other reasons still apply. | One entity invisible to semantic dedup; visible to fuzzy. |
| DB write of embedding fails | Existing error handling in `updateEmbeddingSync` | Logged as worker error; retried; status='failed' after 3 attempts. | Same as above. |
| Dedup runs before embedding ready | `checkEmbeddingSimilar` finds null embedding for c1 or c2 | Skips embedding contribution to that pair. Other reasons fire normally. | Edge case: pair surfaces in next dedup pass when embedding lands. Acceptable for MVP. |
| Worker crashes 5+ times (model corrupt, hardware) | Existing `MAX_WORKER_CRASHES` guard | Workers stop spawning; `isAvailable()` flips to false; logged. | Feature degrades to no-op for the rest of the session. App restart re-attempts. |

## 9. Threshold + tuning

- `COSINE_THRESHOLD = 0.85` — hardcoded constant in `duplicateMatchStrategies.ts`
- `embedding_similar: 0.8` weight — already exists at `duplicateMatchStrategies.ts:101`; we just start populating the reason
- Reason `score` = `0.8 * cosine_sim` — partial credit for partial matches (sim 0.85 → 0.68 confidence contribution; sim 0.95 → 0.76)
- User-tunable threshold UI deferred to follow-up

## 10. Phasing — recommended PR sequence

| Phase | PR | Scope | Verify before next |
|---|---|---|---|
| **0** | n/a | Verify in scratch worktree: (a) `TransformersService.generateEmbedding` returns real Float32Array(384); (b) sqlite-vec extension loads in dev AND packaged Electron build; (c) `EntityRepository.updateEmbedding` writes BLOB roundtrip; (d) MiniLM-L6 cold-start latency acceptable (<5s); (e) `entities.embedding_model`, `entities.embedding_version`, AND `entities.embedding_status` columns exist (Story 2.3 AC); (f) `entityToSearchableText` returns sane text for Contact + Company | Findings inform whether spec scope changes |
| **0a** | epic-45-author | **Author Epic 45 file.** Create `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` with frontmatter from §1.1 + intro + 6 stories using verbatim text from §11. Update `_bmad-output/planning-artifacts/epics/index.md` to reference Epic 45 (42 product epics now, gaps unchanged). Tiny PR (~250 lines new file + ~5-line index entry). Lands the AC bar BEFORE implementation. | Phase 0 green |
| **1** | epic-45-story-1 | **Implements Story 45.1.** Build `EntityEventEmitter` + integrate into `EntityCrudService` + `EntityBatchService`. Add `onEntityEvent` to `EntityServiceFacade`. Tests for event emission. **No embedding-related changes yet.** | Phase 0a merged |
| **2** | epic-45-story-2-3 | **Implements Stories 45.2 + 45.3.** Build `IEmbeddingProvider` + `TransformersEmbeddingProvider` (45.2). Refactor `EntityEmbeddingService` constructor to take provider. Wire `registerEntityEventListeners` at composition root (45.3). End-to-end test: create-contact → `embedding_status='complete'`. | Phase 1 merged |
| **3** | epic-45-story-4 | **Implements Story 45.4.** Add `checkEmbeddingSimilar` to `duplicateMatchStrategies.ts`. Replace dead `case 'embedding_similar': break;` in `DuplicateScanService.ts:318`. Tests with mocked vector repo. End-to-end test: 2 near-dupe contacts → dedup surfaces them with `embedding_similar` reason. Performance test: 1,000-entity scan completes in <30s (Story 4.1 AC bar preserved). | Phase 2 merged |
| **4** | epic-45-story-5 | **Implements Story 45.5.** Build `EmbeddingBackfillService` + wire into app start. Tests for idempotency (skip status='complete' / 'failed'). Manual smoke on 50-contact dataset with intentional near-dupes. | Phase 3 merged |
| **5** | epic-45-story-6 | **Implements Story 45.6.** Delete dead `injectEntityEmbeddingService` setter, `EmbeddingCoordinator` stub, theater contract test. | Phase 4 merged |

7 PRs total (Phase 0 verification + Phase 0a BMAD + Phases 1-5). Estimated 6-10 hours of focused implementation work + reviews + Phase 0 (~30 min) + Phase 0a (~15 min).

## 11. Verbatim Epic 45 file content (for Phase 0a PR)

The Phase 0a PR creates `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` with the following content. Format mirrors `epic-44-linkedin-profile-tab.md`'s frontmatter + intro + per-story Given/When/Then structure.

```markdown
---
epicNumber: 45
title: 'Semantic Embedding Substrate + Dedup MVP'
status: 'draft'
dependencies:
  - 2  # Local AI Infrastructure — Stories 2.3, 2.4 substrate
  - 4  # Duplicate Detection & Merge — Story 4.1 consumer
relatedEpics:
  - 3  # Search & Discovery — Story 3.2 future consumer of substrate
  - 11 # Relationship Intelligence — future consumer
sourceFile: 'authored 2026-05-07 from architectural audit + brainstorming session'
authoredAt: '2026-05-07'
---

## Epic 45: Semantic Embedding Substrate + Dedup MVP

This epic wires the existing-but-unconnected embedding infrastructure (the real `EntityEmbeddingService` with queue + workers + rate limiter, the `TransformersService` MiniLM-L6-v2 model, the `entities.embedding` BLOB column, the `SqliteVecRepository`) into the entity CRUD path, then uses the resulting embeddings as a new `embedding_similar` match reason in deduplication. The substrate is provider-agnostic — only `TransformersEmbeddingProvider` ships in MVP, but Stories 2.4 (AI Provider Fallback Chain) and future Ollama work can drop in additional providers without changing consumers.

**Why now:** Story 2.3 specified the *what* (compute embeddings on entity create/update) and Story 4.1 declared `embedding_similar` as a match reason with weight 0.8, but the implementation was never wired. The 2026-05-06 architectural audit verified five layers of dead code (`case 'embedding_similar': break;`, broken `setEntityEmbeddingService` defensive check, stub `EmbeddingCoordinator`). This epic ships the working substrate + first proof-of-value consumer (semantic dedup) as a coherent, reviewable unit.

**FRs covered:** FR29 (entity similarity computation, from Epic 02), FR30 (provider fallback, from Epic 02), FR32 (AI-powered dedup, from Epic 04 — semantic branch).

**Implementation reference:** `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.

### Story 45.1: Entity Event Emitter Infrastructure

As a developer maintaining the Knowledge Graph,
I want entity create/update operations to emit typed events,
So that subscribers (embedding service today; semantic search indexer + suggestion ranker tomorrow) can react to entity lifecycle without each caller needing explicit knowledge of every consumer.

**Acceptance Criteria:**

**Given** EntityCrudService.createEntity successfully persists an entity
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'created'` with the entity payload
**And** the IPC response is NOT blocked by subscriber work

**Given** EntityCrudService.updateEntity successfully persists an entity update
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'updated'` with `{entity, oldEntity}` payload

**Given** EntityBatchService.batchCreate successfully commits a transaction of N entities
**When** the transaction commits
**Then** the emitter emits `'created'` once per successfully-created entity
**And** zero events are emitted if the transaction rolls back

**Given** EntityServiceFacade exposes the bus to consumers
**When** a consumer calls `entityService.onEntityEvent(event, handler)`
**Then** the handler is invoked on every matching emit
**And** errors thrown by one handler do NOT prevent other handlers from being invoked
**And** the API mirrors the existing RelationshipEventEmitter pattern

---

### Story 45.2: IEmbeddingProvider Interface + Transformers Adapter

As a developer evolving PersonalFLOW's AI capabilities,
I want a typed provider abstraction over embedding generation,
So that Story 2.4's fallback chain (Ollama-primary → Transformers.js-fallback) can ship for embeddings the same way it shipped for text-gen, without retrofitting consumers when new providers arrive.

**Acceptance Criteria:**

**Given** the embedding subsystem is initialized
**When** `EntityEmbeddingService` is constructed
**Then** it accepts an `IEmbeddingProvider` instead of a concrete `TransformersService`
**And** `IEmbeddingProvider` exposes `isAvailable()`, `generateEmbedding(text)`, `dimensions`, `modelId`, `modelVersion`

**Given** the MVP ships only one provider
**When** the composition root builds the embedding subsystem
**Then** `TransformersEmbeddingProvider` (a thin adapter wrapping the existing `TransformersService`) is instantiated
**And** its `dimensions` returns 384, `modelId` returns the MiniLM-L6 identifier, `modelVersion` returns the bundled version

**Given** a consumer needs to record provenance
**When** an embedding is persisted
**Then** `entities.embedding_model` and `entities.embedding_version` are populated from `provider.modelId` and `provider.modelVersion`
**And** future model swaps can be detected by comparing stored values to current provider values

---

### Story 45.3: Wire Embedding Generation on Entity Events

As a user creating or updating a contact,
I want an embedding to be generated automatically in the background,
So that semantic duplicate detection and semantic search work without me ever touching an "Generate Embeddings" button (per Story 2.3's "background, no UI block" AC).

**Acceptance Criteria:**

**Given** EntityEmbeddingService and EntityServiceFacade are wired at the composition root
**When** initialization completes
**Then** `embeddingService.registerEntityEventListeners(entityService)` has been called
**And** the existing dead `injectEntityEmbeddingService` setter check in serviceManager.ts is removed

**Given** a Contact or Company entity is created
**When** the `'created'` event fires
**Then** the embedding service enqueues a job for that entity
**And** within ~3 seconds the entity row's embedding column is populated and `embedding_status = 'complete'` (Story 2.3 AC)

**Given** a Contact's name, company, or notes field is updated
**When** the `'updated'` event fires
**Then** `hasSearchableFieldsChanged(entity, oldEntity)` returns true
**And** the embedding is regenerated (Story 2.3 AC: regen on key-field change)

**Given** the provider is unavailable (Story 2.4 fallback chain exhausted; e.g., Transformers.js failed to load)
**When** an event fires
**Then** the embedding job is logged but no-op'd
**And** the user sees no error
**And** entity CRUD operations are NOT impacted (silent fallback per Story 2.4)

---

### Story 45.4: Populate `embedding_similar` Match Reason in Dedup

As a user reviewing potential duplicates,
I want the system to flag pairs that are SEMANTICALLY similar even when their names/emails differ,
So that I catch duplicates like "Bob Smith" and "Robert Smith @ Acme" that string-based matching misses.

**Acceptance Criteria:**

**Given** the duplicate detection scan compares two contacts as candidate pairs (Story 4.1)
**When** both contacts have computed embeddings
**Then** cosine similarity is computed between their embedding vectors
**And** if similarity ≥ 0.85, an `embedding_similar` match reason is added to the pair
**And** the reason's score contributes weight 0.8 × cosine to the pair's confidence score (matching the existing weight at `duplicateMatchStrategies.ts:101`)

**Given** one or both contacts in a candidate pair lack a computed embedding
**When** the embedding-similar check runs
**Then** the check skips silently (no reason added)
**And** other match reasons (similar name, same email, phone match) still apply normally
**And** the pair is re-evaluated on the next dedup pass when embeddings land

**Given** the duplicate review queue displays a flagged pair (Story 4.2)
**When** the pair includes an `embedding_similar` reason
**Then** the UI surfaces a human-readable label (e.g., "Semantic similarity: 92%") alongside other reasons

**Given** the dedup scan runs on a dataset of up to 1,000 entities
**When** the embedding-similar check is added to each candidate pair
**Then** the scan still completes within 30 seconds (Story 4.1 performance AC preserved)
**And** the additional cost is bounded by the candidate-pair count from blocking, NOT entity count squared

---

### Story 45.5: Backfill Embeddings for Existing Entities on App Start

As a user upgrading PersonalFLOW from a version without semantic dedup,
I want my existing contacts and companies to receive embeddings without me doing anything,
So that semantic duplicate detection works against my full dataset, not just newly-added entities.

**Acceptance Criteria:**

**Given** the app starts and EntityEmbeddingService is initialized
**When** EmbeddingBackfillService runs
**Then** it queries entities of type Contact or Company where `embedding IS NULL` and `embedding_status` is null or NOT in ('failed')
**And** enqueues each via `EntityEmbeddingService.queueEmbeddingGeneration`
**And** processes them through the existing 3-worker queue with 10/sec rate limit

**Given** backfill is in progress
**When** the user uses the app normally
**Then** UI is not blocked
**And** dedup scans run with whatever embeddings are available at query time
**And** progress is logged every 50 entities

**Given** the app is closed mid-backfill
**When** the app restarts
**Then** backfill resumes from where it left off (skips entities with `embedding_status = 'complete'` or `'pending'`)
**And** entities with `embedding_status = 'failed'` are NOT auto-retried (avoid retry storms on broken model; user-triggered manual retry from settings is a follow-up epic)

---

### Story 45.6: Remove Dead Embedding-Coordinator Stubs

As a developer maintaining the codebase,
I want the dead embedding-related stubs removed once Stories 45.1-45.5 ship,
So that the source tree honestly reflects what runs in production (per Appendix A / Story A4.3 source-hygiene goals).

**Acceptance Criteria:**

**Given** Stories 45.3 (event-driven embedding wiring) and 45.5 (backfill) are merged and verified working
**When** Story 45.6 ships
**Then** `src/electron/serviceManager.ts:215-227` (the dead `injectEntityEmbeddingService` setter check) is deleted
**And** `src/electron/services/EmbeddingCoordinator.ts` (stub whose only consumer was deleted in Epic A3c) is deleted
**And** `tests/unit/electron/services/EmbeddingCoordinator.test.ts` (theater contract test that mocks the entire module) is deleted

**Given** the cleanup PR is opened
**When** typecheck and tests run
**Then** no other production code or test imports the deleted symbols (verified via grep)
**And** the changes are pure deletions (no behavior changes)
```

A second small change in Phase 0a updates `_bmad-output/planning-artifacts/epics/index.md` to count Epic 45 in the coverage line (currently *"39 product epics (numbers 1–44)"*, becomes *"40 product epics (numbers 1–45)"*) and adds a one-line summary to the index's epic table.

## 12. Testing strategy

| Layer | What | Where |
|---|---|---|
| **Unit — event emitter** | Mirror `RelationshipEventEmitter` test patterns. Subscribe → emit → verify handler called with right payload. Multiple subscribers, error in one handler doesn't break others. | `tests/unit/services/kg/events/EntityEventEmitter.test.ts` (NEW) |
| **Unit — emit on CRUD** | `EntityCrudService.createEntity`/`updateEntity` emits after success; not after failure. | `tests/unit/services/kg/crud/EntityCrudService.test.ts` (extend) |
| **Unit — emit on batchCreate** | Emits N events after successful commit; emits 0 on rollback. | `tests/unit/services/kg/batch/EntityBatchService.test.ts` (extend) |
| **Unit — embedding consumer** | Event handlers enqueue correctly; no-op for non-embeddable types; respect `isAvailable()`. | `tests/unit/services/kg/EntityEmbeddingService.test.ts` (extend) |
| **Unit — dedup match** | `checkEmbeddingSimilar` populates reason when cosine ≥ 0.85; skips when missing; no-op when vector repo unavailable. | `tests/unit/services/kg/workflows/duplicateMatchStrategies.test.ts` (extend) |
| **Unit — backfill** | Skips status='complete'/'pending'/'failed'; idempotent. | `tests/unit/services/kg/embedding/EmbeddingBackfillService.test.ts` (NEW) |
| **Integration — end-to-end** | Real SQLite + real `EntityCrudService` + **mock provider** returning fixed Float32Array. Create contact → `embedding_status='complete'` → dedup uses it. | `tests/integration/embedding/contact-create-to-dedup-flow.test.ts` (NEW) |
| **Integration — bulk-import flood** | Create 100 contacts via batchCreate → 100 events → queue drains → all 100 embeddings persisted. | `tests/integration/embedding/bulk-import-embedding-flood.test.ts` (NEW) |
| **Manual smoke** | Real model: 50-contact CSV with intentional near-dupes ("Bob Smith Acme" / "Robert Smith @ ACME Corporation") → wait ~30s → run dedup → verify near-dupes surface with "Semantic similarity" reason. | Manual via `personalflow-verify-app` skill at end of Phase 4 |

**Mocked vs real provider in tests**: integration tests use a `MockEmbeddingProvider` returning deterministic Float32Arrays. Real model inference NOT in CI test path (slow + fragile). Real model exercised only via manual smoke at end of Phase 4.

## 13. Verification (per PR)

- `npm run typecheck` (clear `*.tsbuildinfo` first per memory rule on type-narrowing changes)
- `npm run lint --max-warnings=0`
- `npm test` — pre-existing baseline failures only
- Husky pre-push gate
- `gitnexus_impact` before each function/class edit; `gitnexus_detect_changes` before each commit

## 14. Out of scope — explicit defers

| Item | Why deferred |
|---|---|
| **Cross-corpus semantic search** (semantic-only candidate generation, fuzzy-misses) | Approach B in dedup integration. Needs ANN index strategy. Separate spec once MVP validates value. |
| **Semantic search in contact list UI (Story 3.2)** | Different consumer of same substrate. Separate spec. |
| **Suggestion ranking via embeddings (Epic 11)** | Different consumer. Separate spec. |
| **OllamaEmbeddingProvider implementation** | Substrate is provider-agnostic in MVP. Future spec adds Ollama as second provider with Metal acceleration. |
| **CoreML EP for Transformers.js** | Not needed for MVP rate-limited workload. Investigate if rate limit ever lifted (e.g., for autocomplete). |
| **User-tunable cosine threshold UI** | Hardcoded 0.85 for MVP. Add settings UI when usage data shows the right default is non-obvious. |
| **Re-rank flagged pairs after late embedding** | Edge case. Acceptable for MVP — next dedup pass catches it. |
| **Embedding-version migration** (model swap) | Needs tooling for full regen if model changes. `embedding_model`/`embedding_version` columns exist; tooling out of MVP. |
| **GPU acceleration** | CPU + rate limiter is fine for MVP. Revisit if throughput becomes bottleneck. |
| **Telemetry on dedup quality** | Requires user-feedback collection. Out of MVP. |
| **Bulk-import progress UI badge** | Backend logs progress. UI badge is polish — separate UX spec. |

## 15. Critical files reference

**To create (NEW):**
- `src/services/kg/events/EntityEventEmitter.ts`
- `src/services/kg/embedding/providers/IEmbeddingProvider.ts`
- `src/services/kg/embedding/providers/TransformersEmbeddingProvider.ts`
- `src/services/kg/embedding/EmbeddingBackfillService.ts`

**To extend:**
- `src/services/kg/crud/EntityCrudService.ts`
- `src/services/kg/batch/EntityBatchService.ts`
- `src/services/kg/EntityServiceFacade.ts`
- `src/services/kg/EntityEmbeddingService.ts`
- `src/electron/initialization/intelligence-services.ts`
- `src/services/kg/workflows/duplicateMatchStrategies.ts`
- `src/services/kg/workflows/DuplicateScanService.ts`

**To delete:**
- `src/electron/serviceManager.ts:215-227` (dead `injectEntityEmbeddingService`)
- `src/electron/services/EmbeddingCoordinator.ts` (orphan stub)
- `tests/unit/electron/services/EmbeddingCoordinator.test.ts` (theater contract test)

**Existing patterns to reuse:**
- `src/services/kg/events/RelationshipEventEmitter.ts` — direct precedent for `EntityEventEmitter`
- `src/services/ai/AIProviderManager.ts` — direct precedent for `IEmbeddingProvider` (Ollama-vs-Transformers fallback pattern)
- `src/services/kg/EntityEmbeddingService.ts:340-367` — already-designed `registerEntityEventListeners` consumer
