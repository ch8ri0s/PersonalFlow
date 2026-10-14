# Story 40.3: Observability for Entity Write Latency

Status: ready-for-dev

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

- [ ] Task 1: Add timing instrumentation to `EntityAuditWriter` (AC: #1, #2, #3)
  - [ ] Import `logger` from `src/utils/logger.ts`
  - [ ] Add `private readonly nfr1BudgetMs: number` constant (read from Story 40.1 inventory; default to a conservative 50ms if not set)
  - [ ] Wrap the write body with `performance.now()` start/end
  - [ ] On completion: if `duration_ms < budget` → `logger.debug(...)`, else → `logger.warn(...)`

- [ ] Task 2: Unit tests for logging (AC: #4)
  - [ ] In `tests/unit/services/kg/audit/EntityAuditWriter.test.ts` (from Story 40.2):
    - [ ] Test: fast write → `logger.debug` called with correct `{ op, entity_id, field_count, duration_ms }`
    - [ ] Test: slow write (mock `performance.now` to return large delta) → `logger.warn` called with `{ budget_ms, overrun_ms }`
  - [ ] Mock `logger` as a vi.fn() spy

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

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
