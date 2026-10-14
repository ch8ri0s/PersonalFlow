# Story 40.1: Call-Site Inventory & Latency Baseline for Entity Writes

Status: ready-for-dev

## Story

As a PersonalFLOW maintainer planning the observation-emission wrapper,
I want a complete inventory of every code path that writes to `entities.properties` and a measured baseline latency for `EntityLifecycleService.update` on a real-size DB,
so that I can correctly scope Story 40.2 and set a defensible NFR1 budget before touching production code.

## Acceptance Criteria

1. **[FR4]** Running `rg -n "UPDATE entities SET" src/`, `rg -n "properties\s*=" src/repositories src/services`, and `rg -n "entities\.properties" src/` — the union of matches is captured in `.scratch/2026-05-XX-entity-write-callsite-inventory.md` with one row per match: `file:line | enclosing function | called-by chain (top 2 levels) | expected to emit observation? (Y/N)`.

2. **[FR4]** Every "N" row in the inventory has a one-line justification (e.g. "test fixture", "migration script", "read-only projection", "seeder").

3. **[NFR1/NFR7]** A dev DB seeded to ≥ 16,000 entities exists (create `scripts/seed-large.ts` that upserts 16,000 Contact entities via the standard repository layer if it doesn't already exist as `npm run seed:large`).

4. **[NFR1/NFR7]** A benchmark harness (`scripts/bench-entity-update.ts`) invokes the primary entity-update path 1,000 times on randomly sampled entities, measuring wall-clock p50/p95/p99 latency. Results are appended to the inventory doc: `p50_ms`, `p95_ms`, `p99_ms`, `sample_size`, `db_entity_count`.

5. **[NFR1]** The inventory doc concludes with a proposed `NFR1 budget = <N> ms p95` with a one-sentence rationale (e.g. "2× baseline p95 allows one extra write + transaction overhead without degrading sync throughput"). Story 40.2 will cite this number.

6. **[NFR7]** The inventory doc is committed to the repo at `.scratch/` (git-ignored for secrets but tracked for engineering docs — confirm `.gitignore` does NOT exclude `.scratch/*.md`).

## Tasks / Subtasks

- [ ] Task 1: Run call-site search and create inventory doc (AC: #1, #2)
  - [ ] Run `rg -n "UPDATE entities SET" src/`
  - [ ] Run `grep -rn "properties" src/repositories/ src/services/` filtering to writes (assignment, UPDATE SQL, INSERT)
  - [ ] For each match: record file:line, enclosing function name, top-2 callers (via grep or manual trace), Y/N flag
  - [ ] For all N rows: write one-line justification
  - [ ] Create `.scratch/2026-05-XX-entity-write-callsite-inventory.md` with the full table
  - [ ] Verify `.gitignore` does not exclude `.scratch/*.md`

- [ ] Task 2: Create large-entity seeder script (AC: #3)
  - [ ] Create `scripts/seed-large.ts` that inserts 16,000 Contact entities into the live dev DB
  - [ ] Use `EntityCRUDRepository` (not raw SQL) so the write path matches production
  - [ ] Add `"seed:large": "tsx scripts/seed-large.ts"` to `package.json` scripts
  - [ ] Run the seeder once to verify it completes without errors

- [ ] Task 3: Create and run benchmark harness (AC: #4, #5)
  - [ ] Create `scripts/bench-entity-update.ts` that opens the dev DB, samples 1,000 random entity IDs from `entities`, and times each call to the primary update path
  - [ ] Use `performance.now()` for measurement; compute p50, p95, p99 from the 1,000 samples
  - [ ] Add `"bench:entity-update": "tsx scripts/bench-entity-update.ts"` to `package.json`
  - [ ] Run the harness and record results in the inventory doc
  - [ ] Propose NFR1 budget (≥ 2× p95 baseline) with rationale in the inventory doc

- [ ] Task 4: Commit inventory doc and scripts (AC: #6)
  - [ ] `git add .scratch/2026-05-XX-entity-write-callsite-inventory.md scripts/seed-large.ts scripts/bench-entity-update.ts package.json`
  - [ ] Commit with message `chore(epic-40): call-site inventory and latency baseline (Story 40.1)`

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

### Completion Notes List

### File List
