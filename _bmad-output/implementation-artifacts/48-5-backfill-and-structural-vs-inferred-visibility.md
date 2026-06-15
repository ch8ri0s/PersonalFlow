# Story 48.5: Backfill & Structural-vs-Inferred Visibility

Status: ready-for-dev

## Story

As a user with an existing contact base,
I want my existing relationships labelled by tier and a summary of how many are structural vs inferred,
so that the new provenance applies retroactively and I can gauge graph trustworthiness.

## Acceptance Criteria

1. **AC1 — `RelationTierBackfillService` exists and is idempotent.**
   `src/services/kg/relationship/RelationTierBackfillService.ts` exposes a single public method:
   ```typescript
   async run(): Promise<BackfillResult>
   ```
   Where `BackfillResult = { structural: number; inferred: number; unknown: number; skipped: number; errors: number }`.
   The service processes only relations with `tier = 'unknown'` (the migration default for pre-existing rows).
   Already-tagged rows (`tier = 'structural'` or `tier = 'inferred'`) are skipped without update.
   Running `run()` twice produces the same final DB state (idempotent).

2. **AC2 — Classification logic.**
   For each `tier = 'unknown'` relation:
   - If `source` is `'csv-import'`, `'linkedin-import'`, `'apple-contacts-import'`, `'gmail-import'`, OR `'manual'` AND `relation_type` matches a key in `STRUCTURAL_RELATION_RULES`: tag `tier = 'structural'`.
   - If `source = 'inferred'` (i.e., `PROMOTED_RELATION_SOURCE`): tag `tier = 'inferred'`.
   - Otherwise: leave as `tier = 'unknown'` (unchanged — do not retry).

3. **AC3 — Backfill runs at app start, throttled.**
   `RelationTierBackfillService.run()` is called from the Electron main process startup path (after migrations, before the window opens) — the same pattern used by `EmbeddingBackfillService` (Epic 45).
   Processing is throttled: max 500 relations per batch, with a 50ms `setImmediate`/`setTimeout` yield between batches to avoid blocking the event loop at startup.

4. **AC4 — Errors are isolated; backfill never crashes the app.**
   Per-relation errors (e.g., DB constraint) are caught, counted, and logged at `warn` level. Processing continues with the next row. The failed relation is left with `tier = 'unknown'` (not retried on the next run — idempotent means `'unknown'` relations are retried, but consistently-failing ones should be diagnosed manually).

5. **AC5 — Structural-vs-inferred breakdown in `getRelationshipStats`.**
   `RelationshipQueryService.getRelationshipStats(entityId)` (already returns `{ total, byType, incoming, outgoing }`) is extended to also return:
   ```typescript
   byTier: { structural: number; inferred: number; unknown: number }
   ```
   This is an additive change to the return type — existing consumers get the new field transparently.

6. **AC6 — Graph-wide rollup available.**
   A new method on `RelationshipQueryService` (or `RelationshipServiceFacade`):
   ```typescript
   async getRelationTierRollup(): Promise<ServiceResult<{ structural: number; inferred: number; unknown: number; total: number }>>
   ```
   Executes a single aggregate SQL query: `SELECT tier, COUNT(*) as count FROM relations WHERE is_current = 1 GROUP BY tier`.
   Response time: < 100ms on 500K relations (single indexed scan if `tier` is in the index, or a full-table aggregate).

7. **AC7 — Rollup is exposed via IPC.**
   A new channel `kg:relation:tierRollup` (GET, no body) returns `{ structural, inferred, unknown, total }`.
   The channel follows the existing IPC patterns (Zod schema validation, rate limiting, ServiceResult wrapping).

8. **AC8 — Breakdown available to Epic 49 consumers.**
   `getRelationTierRollup()` is exported from `RelationshipServiceFacade` so `InsightsService` (Epic 49) can consume it without importing the sub-service directly. This is the cross-epic contract.

9. **AC9 — Tests.**
   - Idempotency: run `RelationTierBackfillService.run()` twice → counts of `structural`/`inferred` are the same after both runs; no row was processed twice.
   - Error isolation: one row throws → `errors: 1`, other rows processed correctly.
   - Correct classification: `source = 'csv-import'` + `relation_type = 'works_at'` → `structural`; `source = 'inferred'` → `inferred`; unknown combination → `unknown`.
   - Rollup: seed 3 structural + 2 inferred + 1 unknown → `getRelationTierRollup()` returns `{ structural: 3, inferred: 2, unknown: 1, total: 6 }`.

## Tasks / Subtasks

- [ ] Task 1: Implement `RelationTierBackfillService` (AC1, AC2, AC3, AC4)
  - [ ] 1.1: Create `src/services/kg/relationship/RelationTierBackfillService.ts`
  - [ ] 1.2: Query `SELECT id, source, relation_type FROM relations WHERE tier = 'unknown' LIMIT 500` in a loop with `setImmediate` yield between batches
  - [ ] 1.3: Classify per AC2 logic using `STRUCTURAL_RELATION_RULES` and `PROMOTED_RELATION_SOURCE` constants
  - [ ] 1.4: Update each row: `UPDATE relations SET tier = ? WHERE id = ?` (direct DB write is acceptable here — performance is the priority, not going through the service layer)
  - [ ] 1.5: Catch per-row errors; accumulate counts

- [ ] Task 2: Wire backfill into app startup (AC3)
  - [ ] 2.1: Find where `EmbeddingBackfillService` or similar is invoked in the Electron main process startup (check `src/electron/main.ts` or `src/electron/services/` composition root)
  - [ ] 2.2: Instantiate `RelationTierBackfillService` and call `run()` in the same location, with the same non-blocking pattern
  - [ ] 2.3: Log the `BackfillResult` at `info` level on completion

- [ ] Task 3: Extend `getRelationshipStats` with `byTier` (AC5)
  - [ ] 3.1: Read `src/services/kg/relationship/RelationshipQueryService.ts` (or the equivalent) fully
  - [ ] 3.2: Add `byTier` subquery to `getRelationshipStats` — a grouped aggregate on `tier` filtered to the entity's relations
  - [ ] 3.3: Update return type; existing consumers are unaffected (additive)

- [ ] Task 4: Implement `getRelationTierRollup` (AC6, AC7, AC8)
  - [ ] 4.1: Add `getRelationTierRollup()` to `RelationshipQueryService`
  - [ ] 4.2: Expose on `RelationshipServiceFacade` (delegate to query service)
  - [ ] 4.3: Register IPC handler `kg:relation:tierRollup` in `src/electron/handlers/migrated/relationHandlers.ts`
  - [ ] 4.4: Add Zod schema for the response in `src/electron/validation/relationSchemas.ts`

- [ ] Task 5: Add index for `tier` (performance, optional but recommended)
  - [ ] 5.1: If `getRelationTierRollup()` benchmarks above 100ms on a seeded 500K relation DB, add `CREATE INDEX idx_relations_tier ON relations(tier)` — add to the existing migration (`20260615000000-add-tier-to-relations.ts`) or a new one

- [ ] Task 6: Tests (AC9)
  - [ ] 6.1: `src/services/kg/relationship/__tests__/RelationTierBackfillService.test.ts` — idempotency, error isolation, classification cases
  - [ ] 6.2: `getRelationTierRollup()` unit test with seeded data
  - [ ] 6.3: Extend existing `getRelationshipStats` tests to assert `byTier` is present
  - [ ] 6.4: `npm run typecheck && npm run lint && npm run test:unit` — all pass

## Dev Notes

### Dependency

Requires Stories 48.1 (tier column + migration) and 48.4 (provenance observations) to be `done`. Story 48.3 (inference gate) must also be `done` so that new `met_at` promotions are tagged correctly before the backfill runs.

### Backfill Pattern

Mirror the existing `EmbeddingBackfillService` pattern from Epic 45. Find it at (likely):
`src/services/kg/EmbeddingBackfillService.ts` or `src/services/kg/embedding/EmbeddingBackfillService.ts`.
The throttling pattern (batch + `setImmediate`) is the established convention for startup background jobs in PersonalFLOW.

### Classification Edge Cases

- `source = 'manual'` + `relation_type = 'works_at'`: classify as `'structural'` (manually created `works_at` are deterministic — the user explicitly linked the contact to a company)
- `source = 'manual'` + `relation_type = 'related_to'`: leave as `'unknown'` (not in the structural registry)
- `source = null` / empty string: leave as `'unknown'`
- `source = 'inferred'`: classify as `'inferred'` regardless of `relation_type`

### IPC Channel Naming

`kg:relation:tierRollup` follows the existing `kg:relation:*` namespace established in `src/electron/handlers/migrated/relationHandlers.ts`. Check that file for the exact registration pattern (handler factory, rate limiting, Zod validation shape).

### Epic 49 Cross-Epic Contract

Story 49.1 (`InsightsService.gapAnalysis`) and Story 49.2 (`gapRollup`) will consume `getRelationTierRollup()`. The facade method must be publicly exported. Story 49 will feature-detect this method's presence (graceful if unavailable in future test environments).

### References

- [Source: Epic 45 — EmbeddingBackfillService] — backfill pattern at startup
- [Source: `src/services/kg/relationship/RelationshipInferenceService.types.ts`] — `PROMOTED_RELATION_SOURCE = 'inferred'`
- [Source: `src/services/kg/relationship/structuralRelationRules.ts` (Story 48.1)] — `STRUCTURAL_RELATION_RULES` for classification
- [Source: `src/electron/handlers/migrated/relationHandlers.ts`] — IPC handler registration pattern
- [Source: Epic 48, Story 48.5] — FR-RT7 coverage
- [Source: Epic 49, Stories 49.1–49.2] — consumer of `getRelationTierRollup`

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
