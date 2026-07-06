# Story 45.5: Backfill Embeddings for Existing Entities on App Start

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user upgrading PersonalFLOW from a version without semantic dedup,
I want my existing contacts and companies to receive embeddings without me doing anything,
so that semantic duplicate detection works against my full dataset, not just newly-added entities.

**Epic context:** Story 45.3 wired the live create/update path. But entities created BEFORE that path existed have `embedding IS NULL`. Story 45.5 adds `EmbeddingBackfillService`, run once fire-and-forget at app start, which scans Contact/Company entities lacking an embedding and enqueues them into the SAME 3-worker / 10-rps queue. Idempotent across restarts; failed entities are NOT auto-retried (avoid retry storms on a broken model).

**Audience:** Backend only. No renderer changes.

**Design principles honored:** async-by-default (uses the existing queue, yields between chunks, `'low'` priority so foreground create/update wins), backfill-on-launch, graceful degradation (no-op when the embedding service is unavailable).

## Acceptance Criteria

1. **AC1 — Query + enqueue eligible entities on start.** When the app starts and `EntityEmbeddingService` is initialized, `EmbeddingBackfillService.backfillAll()` queries entities of type Contact or Company where `embedding IS NULL`, `is_current = 1`, and `embedding_status` is NULL or NOT in (`pending`, `ready`, `failed`) (FR-SE9), and enqueues each via `EntityEmbeddingService.queueEmbeddingGeneration`, processed by the existing 3-worker / 10-rps queue.

2. **AC2 — UI never blocked; progress logged.** While backfill runs, the UI is not blocked (fire-and-forget; yields `interChunkDelayMs` between chunks; `'low'` priority). Dedup scans run with whatever embeddings are available at query time (Story 45.4: pairs lacking embeddings skip silently). Progress is logged at an interval (every 50 enqueued, e.g. `'Embedding backfill progress { queuedSoFar: 250 }'`).

3. **AC3 — Idempotent + resumable across restarts.** If the app is closed mid-backfill and restarts, backfill resumes from where it left off (FR-SE10). Entities with `embedding_status` `'ready'` or `'pending'` are skipped (idempotency), because `enqueueOne` sets status `'pending'` BEFORE enqueue and `findWithoutEmbeddings` excludes pending/ready/failed rows — so each chunk drains the eligible set and the loop terminates naturally.

4. **AC4 — Failed entities not auto-retried.** Entities with `embedding_status = 'failed'` are NOT auto-retried by backfill (excluded by the `findWithoutEmbeddings` status filter), avoiding retry storms on a broken model. A user-triggered manual retry from settings is a follow-up epic, out of scope here.

5. **AC5 — Rate-limited on large datasets.** On a large dataset (e.g. 5,000+ contacts after a major CSV import), the 10-rps limiter prevents thread-pool starvation and battery drain; backfill completes in roughly N/10 seconds (≈8 minutes for 5,000). The user can use the app throughout — semantic dedup quality improves progressively.

6. **AC6 — Graceful no-op when service unavailable.** If `EntityEmbeddingService.isAvailable()` is false (no provider / no vector repo), `backfillAll()` logs "skipped — service unavailable" and returns zero stats without touching the DB (NFR-SE2).

7. **AC7 — Chunked, non-squared scan.** Backfill queries in chunks (default 100) via `EntityRepository.findWithoutEmbeddings(type, chunkSize)` and yields between chunks, so a large corpus never materializes fully in memory and never blocks the event loop.

## Tasks / Subtasks

- [ ] **Task 1 — `EmbeddingBackfillService`** (AC: 1, 2, 3, 6, 7)
  - [ ] 1.1 `src/services/kg/embedding/EmbeddingBackfillService.ts` — constructor `(entityRepository: IEntityRepository, embeddingService: EmbeddingEnqueuer, chunkSize = 100, interChunkDelayMs = 50)`. `EmbeddingEnqueuer` is a narrow interface (`isAvailable`, `shouldGenerateEmbedding`, `updateEmbeddingStatus`, `queueEmbeddingGeneration`) so future service refactors trip the compiler here.
  - [ ] 1.2 `backfillAll()`: early-return zero stats when `!embeddingService.isAvailable()` (AC6). Iterate `BACKFILL_TYPES = ['Contact','Company']`, accumulate `{ queued, skipped, byType }`, log completion with `durationMs`.
  - [ ] 1.3 `backfillType(type)`: `while (true)` loop — `findWithoutEmbeddings(type, chunkSize)`; break on empty batch; `enqueueOne` each; log progress every 50; `sleep(interChunkDelayMs)` between chunks (AC2/AC7).
  - [ ] 1.4 `enqueueOne(entity)`: skip if `!shouldGenerateEmbedding(entity.type)`; else `updateEmbeddingStatus(id,'pending')` THEN `queueEmbeddingGeneration(entity,'low')` (the idempotency seal — AC3); catch/log/return false on throw.

- [ ] **Task 2 — Repository query** (AC: 1, 3, 4)
  - [ ] 2.1 `EntityEmbeddingRepository.findWithoutEmbeddings(type?, limit=100)` selects `is_current=1 AND embedding IS NULL AND (embedding_status IS NULL OR embedding_status NOT IN ('pending','ready','failed'))`, ordered `created_at ASC`, `LIMIT ?`. Confirm this is exposed via `EntityRepositoryFacade` and `IEntityRepository`.

- [ ] **Task 3 — Composition-root scheduling** (AC: 1, 2, 6)
  - [ ] 3.1 In `src/electron/initialization/intelligence-services.ts`, after `registerEntityEventListeners`, construct `EmbeddingBackfillService(entityRepository, entityEmbeddingService)` and `void backfill.backfillAll().catch((e) => logger.warn('Embedding backfill failed', ...))` — fire-and-forget, never awaited in the init path.

- [ ] **Task 4 — Tests** (AC: 1–7)
  - [ ] 4.1 Enqueues all eligible Contact/Company; skips ineligible types; unavailable service → zero stats, no DB reads (AC6).
  - [ ] 4.2 Idempotency: a second `backfillAll()` after the first enqueued everything → zero new enqueues (status filter excludes them) (AC3).
  - [ ] 4.3 Failed entities excluded (AC4).
  - [ ] 4.4 Chunking: a >chunkSize fixture drains across multiple `findWithoutEmbeddings` calls; `sleep` invoked between chunks (AC7).
  - [ ] 4.5 Progress logged at the 50-interval.

## Dev Notes

### Current implementation state (READ FIRST — this service already exists)

Story 45.5 code is present in the branch. Verify against ACs, fill test gaps, do not re-architect.

- **Service present:** `src/services/kg/embedding/EmbeddingBackfillService.ts` (160 lines) — `backfillAll` / `backfillType` / `enqueueOne`; `BACKFILL_TYPES = ['Contact','Company']`; `DEFAULT_CHUNK_SIZE = 100`; `DEFAULT_INTER_CHUNK_DELAY_MS = 50`; `PROGRESS_LOG_INTERVAL = 50`; narrow `EmbeddingEnqueuer` interface. Idempotency seal (`pending` before enqueue) at lines 140–145 with an inline comment. **AC1/AC2/AC3/AC6/AC7 satisfied.**
- **Repo query present:** `src/repositories/entity/EntityEmbeddingRepository.ts:126–152` — `findWithoutEmbeddings` with the exact idempotency status filter (excludes pending/ready/failed) and `created_at ASC` ordering; doc-block explains the resumability rationale. Exposed via `EntityRepositoryFacade.ts:154` and `IEntityRepository.ts:144`. **AC1/AC3/AC4 satisfied.**
- **Scheduling present:** `src/electron/initialization/intelligence-services.ts:239–255` — `new EmbeddingBackfillService(...)` + `void backfill.backfillAll().catch(...)`, fire-and-forget after listener registration. **AC1 scheduling satisfied.**
- **Existing test:** `tests/unit/services/kg/embedding/EmbeddingBackfillService.test.ts` — check coverage vs the AC matrix (idempotency, chunking, unavailable, failed-exclusion) and fill gaps.

Residual work most likely = the large-dataset rate/duration assertion (AC5 — probably a bounded/annotated test, not a hard timing gate) and confirming the composition-root `entityRepository` passed to the backfill is the SAME repo the write path uses.

### Patterns and constraints

- **Idempotency seal ordering is load-bearing** (MEMORY: `backfill-idempotency-seal`): status flips to `'pending'` BEFORE enqueue so a concurrent/subsequent `findWithoutEmbeddings` excludes the row. Reversing the order reintroduces double-enqueue.
- **`'low'` priority** so foreground create/update events (Story 45.3, `'normal'`) always win the queue — never starve the live path with a bulk backfill.
- **Fire-and-forget, never awaited** in init — awaiting would delay app-ready by minutes on a large corpus. The `.catch` is mandatory (an unhandled rejection here would surface as a process warning).
- **Narrow `EmbeddingEnqueuer` interface** (MEMORY: `narrow-handler-service-interfaces`) — do not widen it to the full `EntityEmbeddingService`.
- **`findWithoutEmbeddings` vs `findNeedingEmbeddings`.** Two sibling queries exist: `findWithoutEmbeddings` is BLOB-based (`embedding IS NULL`, `is_current=1`) — the one backfill uses. `findNeedingEmbeddings` is status-based (`deleted_at IS NULL`, different columns/ordering) — do NOT swap them; they have deliberately different semantics.

### Testing strategy

- Unit-test with a fake `EmbeddingEnqueuer` (spy on `queueEmbeddingGeneration`) and a fake repo returning scripted chunks then `[]`.
- Idempotency test: second run returns `queued: 0` because the fake repo's `findWithoutEmbeddings` now excludes the pending rows — model that in the fake.
- Avoid real timers where possible; if asserting `sleep` between chunks, use fake timers rather than wall-clock waits.

### What this story does NOT do

- Does NOT add a manual/user-triggered retry of failed embeddings (follow-up epic).
- Does NOT embed types beyond Contact/Company (the live path in 45.3 embeds more types, but backfill scope is Contact/Company only per epic).
- No renderer, no progress UI (logs only), no IPC.

### Project Structure Notes

Files (already present — verify, do not recreate):

- `src/services/kg/embedding/EmbeddingBackfillService.ts`
- `src/repositories/entity/EntityEmbeddingRepository.ts` (`findWithoutEmbeddings`)
- `src/electron/initialization/intelligence-services.ts` (fire-and-forget scheduling)
- `tests/unit/services/kg/embedding/EmbeddingBackfillService.test.ts`

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.5: Backfill Embeddings for Existing Entities on App Start".
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.
- Queue mechanics reused: `src/services/kg/EntityEmbeddingService.ts` (`queueEmbeddingGeneration`, 3 workers, `RateLimiter` 10-rps).
- MEMORY.md → `backfill-idempotency-seal`, `narrow-handler-service-interfaces`, `idatabaseaccess-no-get-use-all` (repo query shape).

## Previous Story Intelligence (Stories 45.1–45.4)

- **Same queue, same seal.** Backfill enqueues into the exact `EntityEmbeddingService` queue Story 45.3 uses; the `'pending'`-before-enqueue seal from 45.3's `handleEntityCreated` is mirrored in `enqueueOne` — keep them consistent or idempotency breaks.
- **45.4 tolerates partial coverage.** Dedup's `checkEmbeddingSimilar` silently skips pairs with a missing embedding, so backfill quality improving progressively is safe — no scan errors while backfill runs.
- **45.2 provenance** flows for backfilled rows too: each backfilled embedding writes `embedding_model`/`embedding_version`/`embedding_dimensions`, so previously-NULL provenance columns get populated as a side effect (epic AC1 of 45.2 noted this).
- **`isAvailable()` = provider && vectorRepo** (45.2/45.3) is the same gate AC6 checks.

## Open Questions for Architect (resolve before merging the story PR)

1. **AC5 duration test shape.** A 5,000-entity ≈ 8-minute expectation is not a viable CI hard gate. Confirm AC5 is validated by asserting the rate-limiter is engaged (≤ 10 enqueues drained/sec) and stats correctness, rather than a wall-clock duration.
2. **Repo identity.** Confirm the `entityRepository` passed to `EmbeddingBackfillService` at the composition root is the same instance/DB the live write path uses, so `findWithoutEmbeddings`'s status filter sees the seal set by concurrent live enqueues.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
