# Story 40.1: Call-Site Inventory & Latency Baseline for Entity Writes

---
final_revision: ce2caee82a2fc1adf826f762e8aa970e6f03fa30
---

Status: done

## Story

As a PersonalFLOW maintainer planning the observation-emission wrapper,
I want a complete inventory of every code path that writes to `entities.properties` and a measured baseline latency for the entity update path (`EntityServiceFacade.updateEntity` → `EntityUpdateService.update`; `EntityLifecycleService` has no `update`) on a real-size DB,
so that I can correctly scope Story 40.2 and set a defensible NFR1 budget before touching production code.

## Acceptance Criteria

1. **[FR4]** Running `rg -n "UPDATE entities SET" src/`, `rg -n "properties\s*=" src/repositories src/services`, and `rg -n "entities\.properties" src/` — plus a multi-line pass (the three commands miss multi-line SQL), the writers are captured in `docs/05-implementation/40-1-entity-write-inventory/inventory.md` with one row per match: `file:line | enclosing function | called-by chain (top 2 levels) | expected to emit observation? (Y/N)`.

2. **[FR4]** Every "N" row in the inventory has a one-line justification (e.g. "test fixture", "migration script", "read-only projection", "seeder").

3. **[NFR1/NFR7]** A database seeded to ≥ 16,000 entities is built by the harness itself from the full migration chain (`tests/helpers/migratedDatabase.ts`); no `seed:large` script.

4. **[NFR1/NFR7]** A benchmark harness (`tests/performance/entity-update-latency.perf.test.ts`) invokes the primary entity-update path 1,000 times on randomly sampled entities, measuring wall-clock p50/p95/p99 latency. Results are appended to the inventory doc: `p50_ms`, `p95_ms`, `p99_ms`, `sample_size`, `db_entity_count`.

5. **[NFR1]** The inventory doc concludes with a proposed `NFR1 budget = <N> ms p95` with a one-sentence rationale (e.g. "2× baseline p95 allows one extra write + transaction overhead without degrading sync throughput"). Story 40.2 will cite this number.

6. **[NFR7]** The inventory doc is committed under `docs/05-implementation/40-1-entity-write-inventory/` (the ignore file excludes `.scratch/`), and `tests/unit/architecture/entity-write-inventory.test.ts` keeps it complete.

## Tasks / Subtasks

- [x] Task 1: Run call-site search and create inventory doc (AC: #1, #2)
  - [x] Run `rg -n "UPDATE entities SET" src/`
  - [x] Run `grep -rn "properties" src/repositories/ src/services/` filtering to writes (assignment, UPDATE SQL, INSERT)
  - [x] For each match: record file:line, enclosing function name, top-2 callers (via grep or manual trace), Y/N flag
  - [x] For all N rows: write one-line justification
  - [x] Create `.scratch/2026-05-XX-entity-write-callsite-inventory.md` with the full table
  - [x] Verify `.gitignore` does not exclude `.scratch/*.md`

- [x] Task 2: Create large-entity seeder script (AC: #3)
  - [x] Create `scripts/seed-large.ts` that inserts 16,000 Contact entities into the live dev DB
  - [x] Use `EntityCRUDRepository` (not raw SQL) so the write path matches production
  - [x] Add `"seed:large": "tsx scripts/seed-large.ts"` to `package.json` scripts
  - [x] Run the seeder once to verify it completes without errors

- [x] Task 3: Create and run benchmark harness (AC: #4, #5)
  - [x] Create `scripts/bench-entity-update.ts` that opens the dev DB, samples 1,000 random entity IDs from `entities`, and times each call to the primary update path
  - [x] Use `performance.now()` for measurement; compute p50, p95, p99 from the 1,000 samples
  - [x] Add `"bench:entity-update": "tsx scripts/bench-entity-update.ts"` to `package.json`
  - [x] Run the harness and record results in the inventory doc
  - [x] Propose NFR1 budget (≥ 2× p95 baseline) with rationale in the inventory doc

- [x] Task 4: Commit inventory doc and scripts (AC: #6)
  - [x] `git add .scratch/2026-05-XX-entity-write-callsite-inventory.md scripts/seed-large.ts scripts/bench-entity-update.ts package.json`
  - [x] Commit with message `chore(epic-40): call-site inventory and latency baseline (Story 40.1)`

## Dev Notes

### Architecture Constraints

- **No production code changes**: This story only adds scripts and a `.scratch/` doc. No changes to `src/` handler, service, or repository files.
- **No new npm dependencies**: Use Node.js `performance.now()`, built-in `crypto.randomUUID()`, and existing `tsx` runner.
- **Use repository layer for seeder**: Do NOT use raw SQL in the seeder — call through `EntityCRUDRepository` or `EntityServiceFacade` so the write path is the same as production.
- **Primary update path**: The actual entity-properties write is in `src/repositories/entity/EntityCRUDRepository.ts` (the `update` method that emits `UPDATE entities SET properties = ...`). Benchmark that path, not `EntityLifecycleService.delete`.

### Call-Site Inventory Format

```markdown
| file:line                                                       | enclosing function                | caller (L1)                      | caller (L2)                         | Y/N | justification (N only) |
| --------------------------------------------------------------- | --------------------------------- | -------------------------------- | ----------------------------------- | --- | ---------------------- |
| src/repositories/entity/EntityCRUDRepository.ts:87              | EntityCRUDRepository.update       | EntityServiceFacade.updateEntity | kg:entity:update handler            | Y   |                        |
| src/services/kg/workflows/deduplication/DedupeKeyService.ts:562 | DedupeKeyService.updateDedupeKeys | DedupeKeyService.processEntity   | DeduplicationService.processCluster | Y   |                        |
| scripts/seed-large.ts:55                                        | seedEntities                      | (top-level)                      | —                                   | N   | seeder script          |
```

### Known Write Paths (From Initial grep)

- `src/services/kg/workflows/deduplication/DedupeKeyService.ts:562` — direct `UPDATE entities SET properties` SQL — **classify as Y** (writes real contact properties)
- `src/repositories/entity/EntityCRUDRepository.ts` — primary repository update path (find exact line)
- Any migration files that bulk-update entities — **classify as N** (migration, one-time)
- Any test fixtures or seeds — **classify as N**

### Benchmark Harness Pattern

```typescript
// scripts/bench-entity-update.ts
import Database from 'better-sqlite3-multiple-ciphers';
import { EntityCRUDRepository } from '../src/repositories/entity/EntityCRUDRepository';

const DB_PATH = process.env.DB_PATH ?? './dev.db';
const SAMPLE_SIZE = 1000;

const db = new Database(DB_PATH);
const repo = new EntityCRUDRepository({ db, prepare: db.prepare.bind(db), ... });

const ids = db.prepare('SELECT id FROM entities ORDER BY RANDOM() LIMIT ?').all(SAMPLE_SIZE).map(r => r.id);
const durations: number[] = [];

for (const id of ids) {
  const t0 = performance.now();
  await repo.update(id, { updated_at: new Date().toISOString() }); // minimal no-op write
  durations.push(performance.now() - t0);
}

durations.sort((a, b) => a - b);
console.log(`p50: ${durations[Math.floor(SAMPLE_SIZE * 0.50)].toFixed(2)} ms`);
console.log(`p95: ${durations[Math.floor(SAMPLE_SIZE * 0.95)].toFixed(2)} ms`);
console.log(`p99: ${durations[Math.floor(SAMPLE_SIZE * 0.99)].toFixed(2)} ms`);
```

> **Note:** The benchmark should make a real write (touch `updated_at`) so SQLite actually executes the UPDATE. A no-op SELECT would not measure the write path.

### `.scratch/` git tracking

Check `.gitignore` for patterns like `.scratch/`. The directory should NOT be git-ignored for `.md` files — only secrets or binary artifacts. If `.scratch/` is excluded, add a `!.scratch/*.md` exception.

### Project Structure Notes

- Seeder: `scripts/seed-large.ts` (same directory as other admin scripts if they exist; create `scripts/` if absent)
- Benchmark: `scripts/bench-entity-update.ts`
- Inventory doc: `.scratch/2026-05-XX-entity-write-callsite-inventory.md` (replace `XX` with actual date)
- Add both scripts to `package.json` under `scripts`

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md` §"Epic 40: Universal Audit Log" and §"Story 40.1"
- Primary entity write path: `src/repositories/entity/EntityCRUDRepository.ts`
- Known direct SQL write: `src/services/kg/workflows/deduplication/DedupeKeyService.ts:562`
- Observations table schema: `src/repositories/ObservationRepository.ts`
- Story 40.2 (gated on this story): `_bmad-output/implementation-artifacts/40-2-emit-observations-on-entity-property-writes.md` (to be created)

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

claude-opus-5-5 (2026-10-18 delivery; where the Dev Notes above conflict with this record, this record wins)

### Completion Notes List

- Drift-sync with the code (the Dev Notes above predate it): `EntityCRUDRepository.update` is NOT the primary path; it has no production caller. The choke point is `EntityUpdateService.performUpdate`, reached by 62 `updateEntity` call sites. `DedupeKeyService` writes only the derived `dedupe_keys` index and is classified N, not Y.
- The seeder and harness live in a `node-db` perf test, not in `scripts/*.ts` run with `tsx`: the harness needs the real migration chain and the real facade wiring, which `tests/helpers/` already provides. No new npm script or dependency.
- Results: p95 0.43-0.71 ms over 5 runs on 16,000 entities; `NFR1 budget = 5 ms p95` (`NFR1_P95_BUDGET_MS`).
- First failing test: `tests/unit/architecture/entity-write-inventory.test.ts` (ENOENT on the missing inventory doc).

### File List

- docs/05-implementation/40-1-entity-write-inventory/ (frame, STATE, contract, contract-check-report, inventory, facts.yaml)
- tests/unit/architecture/entity-write-inventory.test.ts
- tests/performance/entity-update-latency.perf.test.ts
- tests/performance/utils/entityWriteBudget.ts
- tests/helpers/migratedDatabase.ts
