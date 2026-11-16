# Story 40.3: Observability for Entity Write Latency

---

final_revision: 1abfbb58a6c598d782ab5a15c63b6cb91cfd5a0a
---

Status: done

## Story

As a PersonalFLOW operator running the app in production,
I want write latency for entity property updates to be visible in the existing logging pipeline,
so that I can verify the NFR1 budget is holding after Story 40.2 ships and spot regressions before they compound.

## Acceptance Criteria

1. **[NFR7]** Every call to `writeEntityWithAudit` emits a `debug`-level log entry via `src/utils/logger.ts` with shape `{ op: 'writeEntityWithAudit', entity_id, field_count, duration_ms }`.

2. **[NFR7]** When `duration_ms` exceeds the NFR1 budget (stored as a constant in `EntityAuditWriter`), the log level is upgraded to `warn` and the entry includes `{ budget_ms, overrun_ms }`.

3. **[NFR7]** A developer querying recent debug logs can compute p50/p95 from the `duration_ms` values without a separate profiling run.

4. **[NFR7]** Unit tests: one test simulates a fast call and asserts `debug`-level log with correct fields; one test simulates a slow call (mock timing) and asserts `warn`-level log with `overrun_ms` populated.

## Tasks / Subtasks

- [x] Task 1: Add timing instrumentation to `EntityAuditWriter` (AC: #1, #2, #3)
  - [x] Import `logger` from `src/utils/logger.ts`
  - [x] Budget constant — as built: module-level `export const NFR1_P95_BUDGET_MS = 5` (there is no class; 40.1 recorded 5 ms p95, not 50 ms)
  - [x] Wrap the write body with `performance.now()` start/end
  - [x] On completion: `duration_ms <= budget` → `logger.debug(...)`, `> budget` → `logger.warn(...)` (exactly at budget stays debug, per "exceeds")

- [x] Task 2: Unit tests for logging (AC: #4)
  - [x] In `tests/unit/services/kg/audit/EntityAuditWriter.test.ts` (from Story 40.2):
    - [x] Test: fast write → `logger.debug` called with correct `{ op, entity_id, field_count, duration_ms }`
    - [x] Test: slow write (mock `performance.now` to return large delta) → `logger.warn` called with `{ budget_ms, overrun_ms }`
  - [x] Logger: asserted through the global `vi.fn()` mock in `tests/setup/vitest.setup.base.ts`

## Dev Notes

### Architecture Constraints

- **Use existing `logger`**: `import { logger } from '../../../utils/logger'` — do NOT introduce a new logging dependency.
- **Budget as named constant**: Store `NFR1_BUDGET_MS` as a private static or module-level constant in `EntityAuditWriter.ts`. The actual value comes from Story 40.1's inventory doc. Use `50` as a safe default if the inventory hasn't been committed yet when this story is developed.
- **No async overhead**: `performance.now()` is synchronous and sub-microsecond — safe to call inside a sync write path.

### Log Entry Shape

```typescript
// debug (normal case)
logger.debug('writeEntityWithAudit', {
  op: 'writeEntityWithAudit',
  entity_id: entityId,
  field_count: changedFields.length,
  duration_ms: Math.round(durationMs * 100) / 100, // 2 decimal places
});

// warn (budget exceeded)
logger.warn('writeEntityWithAudit exceeded NFR1 budget', {
  op: 'writeEntityWithAudit',
  entity_id: entityId,
  field_count: changedFields.length,
  duration_ms: Math.round(durationMs * 100) / 100,
  budget_ms: NFR1_BUDGET_MS,
  overrun_ms: Math.round((durationMs - NFR1_BUDGET_MS) * 100) / 100,
});
```

### Mocking `performance.now` in Tests

```typescript
import { vi } from 'vitest';
let callCount = 0;
vi.spyOn(performance, 'now').mockImplementation(() =>
  callCount++ === 0 ? 0 : 9999
);
// First call (start) returns 0, second (end) returns 9999 → duration = 9999 ms → triggers warn
```

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md` §"Story 40.3"
- `EntityAuditWriter`: `src/services/kg/audit/EntityAuditWriter.ts` (created in Story 40.2)
- Logger: `src/utils/logger.ts`
- NFR1 budget: `.scratch/2026-05-XX-entity-write-callsite-inventory.md` (from Story 40.1)
- Story 40.2 tests: `tests/unit/services/kg/audit/EntityAuditWriter.test.ts`

## Dev Agent Record

### Agent Model Used

claude-opus-5-5 (bmad-build-auto)

### Debug Log References

- Perf harness re-run (`tests/performance/entity-update-latency.perf.test.ts`): p50 0.379 ms, p95 1.058 ms, p99 5.571 ms at 16,000 entities, budget 5 ms p95.

### Completion Notes List

- Built from [spec-40-3-observability-for-entity-write-latency.md](spec-40-3-observability-for-entity-write-latency.md) (baseline 384fba813c7182731c4b8ced95fe9ecbfb5d9500).
- Stale story text corrected: no `EntityAuditWriter` class exists (the writer is the module function `writeEntityWithAudit`), and the NFR1 budget is 5 ms p95 from the 40.1 inventory, not a 50 ms default in `.scratch/`. The constant now lives in `EntityAuditWriter.ts`; `tests/performance/utils/entityWriteBudget.ts` re-exports it, so the inventory guard and perf harness read the same value.
- The log is emitted only after the UPDATE matched one row, with ids and counts only (no field names or values). Durations rounded to 2 decimals.
- Deferred: packaged builds drop `debug` entries (logger level `info`), so production logs show only overruns; p50/p95 is computable from dev sessions.

### File List

- src/services/kg/audit/EntityAuditWriter.ts
- tests/performance/utils/entityWriteBudget.ts
- tests/unit/services/kg/audit/EntityAuditWriter.test.ts
- docs/05-implementation/40-1-entity-write-inventory/inventory.md
- _bmad-output/implementation-artifacts/spec-40-3-observability-for-entity-write-latency.md
