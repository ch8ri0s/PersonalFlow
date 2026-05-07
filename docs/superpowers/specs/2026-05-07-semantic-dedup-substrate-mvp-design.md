# Semantic Deduplication Substrate + MVP

**Date**: 2026-05-07
**Status**: Design approved (brainstormed via superpowers brainstorming skill)
**Scope**: Implementation layer connecting BMAD Story 2.3 (compute embeddings) + Story 2.4 (provider fallback chain) + Story 4.1 (AI-powered dedup) into a working semantic-dedup MVP. Substrate is provider-agnostic to support future Ollama-embeddings, semantic search (Story 3.2), and suggestion ranking (Epic 11) without rework.

---

## 1. BMAD alignment

This is **NOT a new epic**. It's the implementation layer for three already-validated BMAD stories that have specified the *capabilities* but not the *architecture* connecting them.

| Story | Epic | Specifies | Status today |
|---|---|---|---|
| **Story 2.3** — Compute Entity Similarity Embeddings | 02 (Local AI Infrastructure) | 384-dim MiniLM, BLOB storage, `embedding_status = 'complete'` marking, regen on key-field updates | Not implemented (infrastructure exists, never wired) |
| **Story 2.4** — AI Provider Fallback Chain | 02 | Ollama-primary + Transformers.js-fallback with silent fallback semantics | Implemented for text-gen via `AIProviderManager`, not for embeddings |
| **Story 4.1** — AI-Powered Duplicate Detection | 04 (Duplicate Detection & Merge) | Match-reason + confidence-score on duplicates; 30s scan ceiling for 1,000 entities | Implemented for fuzzy/phonetic; semantic branch is dead (`case 'embedding_similar': break;`) |

### 1.1 Proposed BMAD story additions

A separate small artifact PR (Phase 0a) inserts these into the relevant epic markdown files using the existing `### Story X.Y` Given/When/Then format:

- **Story 2.3a** — *Wire Entity Embedding Generation via Event Emitter* (refines Story 2.3 with explicit trigger architecture)
- **Story 2.7** — *Backfill Embeddings for Existing Entities on App Start* (new story under Epic 02; addresses the gap "what about entities created before embedding infrastructure existed")
- **Story 4.1a** — *Populate `embedding_similar` Match Reason in Dedup Strategies* (refines Story 4.1 with the missing implementation detail)
- **Sub-task A4.3.x** — *Remove dead embedding-coordinator stubs* (under Appendix A's source-hygiene Story A4.3)

The verbatim Given/When/Then text for these story additions is captured in §11 below.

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
| Backfill | Background backfill on first launch | New Story 2.7 |
| Wiring | Event emitter on `EntityServiceFacade` (mirror `RelationshipEventEmitter`) | New Story 2.3a |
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
| **0a** | sem-dedup-bmad | **BMAD source-of-truth PR**: insert Story 2.3a, Story 2.7, Story 4.1a, Sub-task A4.3.x into the relevant epic markdown files using the verbatim Given/When/Then text from §11. Tiny PR (~150 lines added across 3 files). Lands the AC bar BEFORE implementation. | Phase 0 green |
| **1** | sem-dedup-1 | **Implements Story 2.3a (event emitter half).** Build `EntityEventEmitter` + integrate into `EntityCrudService` + `EntityBatchService`. Add `onEntityEvent` to `EntityServiceFacade`. Tests for event emission. **No embedding-related changes yet.** | Phase 0a merged |
| **2** | sem-dedup-2 | **Implements Story 2.3 + Story 2.4 + Story 2.3a (embedding half).** Build `IEmbeddingProvider` + `TransformersEmbeddingProvider`. Refactor `EntityEmbeddingService` constructor to take provider. Wire `registerEntityEventListeners` at composition root. Delete dead `injectEntityEmbeddingService` (Sub-task A4.3.x partial). End-to-end test: create-contact → `embedding_status='complete'`. | Phase 1 merged |
| **3** | sem-dedup-3 | **Implements Story 4.1a.** Add `checkEmbeddingSimilar` to `duplicateMatchStrategies.ts`. Replace dead `case 'embedding_similar': break;` in `DuplicateScanService.ts:318`. Tests with mocked vector repo. End-to-end test: 2 near-dupe contacts → dedup surfaces them with `embedding_similar` reason. Performance test: 1,000-entity scan completes in <30s (Story 4.1 AC). | Phase 2 merged |
| **4** | sem-dedup-4 | **Implements Story 2.7.** Build `EmbeddingBackfillService` + wire into app start. Tests for idempotency (skip status='complete' / 'failed'). Manual smoke on 50-contact dataset with intentional near-dupes. | Phase 3 merged |
| **5** | sem-dedup-5 | **Completes Sub-task A4.3.x.** Delete `EmbeddingCoordinator` stub + theater contract test. | Phase 4 merged |

7 PRs total (Phase 0 verification + Phase 0a BMAD + Phases 1-5). Estimated 6-10 hours of focused implementation work + reviews + Phase 0 (~30 min) + Phase 0a (~15 min).

## 11. Proposed BMAD story additions (verbatim text for Phase 0a PR)

### 11.1 Add to `epic-02-local-ai-infrastructure.md` (after Story 2.3)

```markdown
### Story 2.3a: Wire Entity Embedding Generation via Event Emitter

As a developer maintaining the Knowledge Graph,
I want entity create/update operations to emit typed events that the embedding service subscribes to,
So that embedding generation is triggered consistently from every entity-creation entry point (manual save, CSV import, LinkedIn capture, Apple sync, batch operations) without each caller needing explicit knowledge of the embedding service.

**Acceptance Criteria:**

**Given** EntityCrudService.createEntity successfully persists an entity
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'created'` with the entity payload
**And** EntityEmbeddingService (subscribed via registerEntityEventListeners) enqueues an embedding job
**And** the IPC response is NOT blocked by embedding generation

**Given** EntityCrudService.updateEntity successfully persists an entity update
**When** the SQL transaction commits
**Then** an EntityEventEmitter emits `'updated'` with `{entity, oldEntity}` payload
**And** EntityEmbeddingService re-enqueues only if `hasSearchableFieldsChanged(entity, oldEntity)` returns true (per Story 2.3 AC: regen on key-field change)

**Given** EntityBatchService.batchCreate successfully commits a transaction of N entities
**When** the transaction commits
**Then** the emitter emits `'created'` once per successfully-created entity
**And** zero events are emitted if the transaction rolls back

**Given** the embedding provider is unavailable (Story 2.4 fallback chain exhausted)
**When** an event is emitted
**Then** the embedding job is logged but no-op'd
**And** entity CRUD operations are NOT impacted (silent fallback per Story 2.4)

---

### Story 2.7: Backfill Embeddings for Existing Entities on App Start

As a user upgrading PersonalFLOW from a prior version,
I want my existing contacts and companies to receive embeddings without me doing anything,
So that semantic duplicate detection and semantic search work against my full dataset, not just newly-added entities.

**Acceptance Criteria:**

**Given** the app starts and EntityEmbeddingService is initialized
**When** EmbeddingBackfillService runs
**Then** it queries entities of type Contact or Company where embedding IS NULL and embedding_status is null or not in ('failed')
**And** enqueues each via EntityEmbeddingService.queueEmbeddingGeneration
**And** processes them through the existing 3-worker queue with 10/sec rate limit

**Given** backfill is in progress
**When** the user uses the app normally
**Then** UI is not blocked
**And** dedup scans run with whatever embeddings are available at query time
**And** progress is logged every 50 entities

**Given** the app is closed mid-backfill
**When** the app restarts
**Then** backfill resumes from where it left off (skips entities with embedding_status = 'complete')
**And** entities with embedding_status = 'failed' are NOT auto-retried (avoid retry storms on broken model)
```

### 11.2 Add to `epic-04-duplicate-detection-merge.md` (after Story 4.1)

```markdown
### Story 4.1a: Populate `embedding_similar` Match Reason in Dedup Strategies

As a user reviewing potential duplicates,
I want the system to flag pairs that are SEMANTICALLY similar even when their names/emails differ,
So that I catch duplicates like "Bob Smith" and "Robert Smith @ Acme" that string-based matching misses.

**Acceptance Criteria:**

**Given** the duplicate detection scan compares two contacts as candidate pairs (Story 4.1)
**When** both contacts have computed embeddings (per Story 2.3)
**Then** cosine similarity is computed between their embedding vectors
**And** if similarity ≥ 0.85, an `embedding_similar` match reason is added to the pair
**And** the reason's score contributes weight 0.8 × cosine to the pair's confidence score

**Given** one or both contacts in a candidate pair lack a computed embedding
**When** the embedding-similar check runs
**Then** the check skips silently (no reason added)
**And** other match reasons (similar name, same email) still apply normally
**And** the pair is re-evaluated on the next dedup pass when embeddings land

**Given** the duplicate review queue displays a flagged pair
**When** the pair includes an `embedding_similar` reason
**Then** the UI surfaces a human-readable label (e.g., "Semantic similarity: 92%") alongside other reasons

**Given** the dedup scan runs on a dataset of up to 1,000 entities (Story 4.1 performance bar)
**When** the embedding-similar check is added to each candidate pair
**Then** the scan still completes within 30 seconds
**And** the additional cost is bounded by the candidate-pair count from blocking, NOT entity count squared
```

### 11.3 Add to `appendix-a-architecture-remediation.md` (sub-task under Story A4.3)

```markdown
**Sub-task A4.3.x: Remove dead embedding-coordinator stubs**

After Story 2.3a + 2.7 + 4.1a ship and the new substrate is verified working:

- Delete `src/electron/serviceManager.ts:215-227` — `injectEntityEmbeddingService` setter check (the `setEntityEmbeddingService` method it checks for never existed)
- Delete `src/electron/services/EmbeddingCoordinator.ts` — stub whose only consumer (`initializeEmbeddings` in main/index.ts) was deleted in Epic A3c
- Delete `tests/unit/electron/services/EmbeddingCoordinator.test.ts` — theater contract test that mocks the entire module
```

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
