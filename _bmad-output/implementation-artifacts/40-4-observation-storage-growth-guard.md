# Story 40.4: Observation Storage Growth Guard

---

final_revision: 9f3a968a20f7961642b3b776231ae1e249cac64b
---

Status: done

## Story

As a PersonalFLOW operator,
I want the `observations` table size to be measurable and bounded relative to total DB size,
so that NFR3 (≤ 10% of DB after 12 months) can be verified and the ADR's re-open trigger is automatically detected.

## Acceptance Criteria

1. **[NFR3]** A new `kg:system:storageStats` IPC channel in `src/electron/handlers/migrated/systemHandlers.ts` returns `{ total_db_bytes: number, observations_bytes: number, observations_ratio: number, observations_row_count: number }` computed from SQLite's `dbstat` virtual table (or `pragma page_count * page_size` for the DB total).

2. **[NFR3]** The handler can be called from DevTools via `await window.kg.storageStats()` (top level — `window.kg.system` is the `kg:system:operation` function) and returns a valid result object with numeric fields.

3. **[NFR3]** When `observations_ratio > 0.10`, the response also includes `{ warning: 'NFR3_BREACH', message: 'Observations exceed 10% of DB size — ADR should be re-opened per decision matrix' }`.

4. **[NFR3]** No UI changes — this story only adds the data access point. A future settings page or admin panel will consume the handler.

5. **[NFR3]** Unit tests cover: normal case (ratio < 10%), breach case (ratio > 10% with warning), and empty `observations` table.

## Tasks / Subtasks

- [x] Task 1: Add `kg:system:storageStats` handler (AC: #1, #2, #3)
  - [x] Add new `factory.register({ channel: 'kg:system:storageStats', ... })` block to `src/electron/handlers/migrated/systemHandlers.ts`
  - [x] Query `dbstat` virtual table to get `observations` page count × page size
  - [x] Query `PRAGMA page_count` and `PRAGMA page_size` for total DB bytes (fallback if `dbstat` unavailable)
  - [x] Compute `observations_ratio = observations_bytes / total_db_bytes`
  - [x] If ratio > 0.10: include `warning` and `message` fields
  - [x] Return `ServiceResult<StorageStatsResult>` shape

- [x] Task 2: Expose in preload and `window.d.ts` (AC: #2)
  - [x] Add `storageStats: () => Promise<any>` to `src/main/preload/system.ts` `systemAPI`
  - [x] Add `storageStats: () => Promise<ServiceResult<StorageStatsResult>>` at the top level of `KGApi` in `src/renderer/src/types/window.d.ts` — not `KGApi.system`, which is already the `kg:system:operation` function
  - [x] Wire the IPC invoke call: `ipcRenderer.invoke('kg:system:storageStats')`

- [x] Task 3: Unit tests (AC: #5)
  - [x] Create `tests/unit/electron/handlers/storageStats.test.ts`
  - [x] Test: normal case → ratio < 0.10 → no `warning` field
  - [x] Test: breach case → mock `observations_bytes` > 10% → `warning: 'NFR3_BREACH'` present
  - [x] Test: empty observations → `observations_bytes = 0`, `observations_row_count = 0`

## Dev Notes

### Architecture Constraints

- **Factory-pattern handler**: Add the channel to the existing `registerSystemHandlers` in `systemHandlers.ts`. Follow the exact same `factory.register({ channel, schema, handler })` pattern used by `kg:system:isReady` (line 41) and `kg:system:operation` (line 276).
- **`db` access in handler**: System handlers receive `services.db` — access it via `services.db?.db.prepare(...)` for synchronous SQLite calls.
- **Rate limit**: 30 requests/min (stat queries are light but not real-time; don't allow polling abuse).
- **`dbstat` availability**: SQLite's `dbstat` virtual table is always available in the bundled `better-sqlite3-multiple-ciphers`. No need to guard against its absence unless targeting older SQLite versions.
- **`observations_bytes` calculation**:
  ```sql
  SELECT SUM(payload) as observations_bytes, COUNT(*) as row_count FROM dbstat WHERE name = 'observations';
  ```
  `payload` in `dbstat` is the total byte usage for the named table.
- **`total_db_bytes` calculation**:
  ```sql
  PRAGMA page_count;  -- total pages
  PRAGMA page_size;   -- bytes per page
  -- total_db_bytes = page_count * page_size
  ```

### TypeScript Types

```typescript
interface StorageStatsResult {
  total_db_bytes: number;
  observations_bytes: number;
  observations_ratio: number;
  observations_row_count: number;
  warning?: 'NFR3_BREACH';
  message?: string;
}
```

### Handler Skeleton

```typescript
factory.register({
  channel: 'kg:system:storageStats',
  schema: z.object({}), // no params
  rateLimit: { maxRequests: 30, windowMs: 60000 },
  handler: async (_params) => {
    if (!services.db) {
      return {
        success: false,
        error: 'Database not ready',
        code: 'SERVICE_UNAVAILABLE',
      };
    }
    const rawDb = services.db.db;
    const pageCount =
      (rawDb.pragma('page_count', { simple: true }) as number) ?? 0;
    const pageSize =
      (rawDb.pragma('page_size', { simple: true }) as number) ?? 4096;
    const totalDbBytes = pageCount * pageSize;

    const obsRow = rawDb
      .prepare(
        `SELECT SUM(payload) as bytes, COUNT(*) as row_count FROM dbstat WHERE name = 'observations'`
      )
      .get() as { bytes: number | null; row_count: number };
    const observationsBytes = obsRow?.bytes ?? 0;
    const observationsRowCount = obsRow?.row_count ?? 0;
    const observationsRatio =
      totalDbBytes > 0 ? observationsBytes / totalDbBytes : 0;

    const result: StorageStatsResult = {
      total_db_bytes: totalDbBytes,
      observations_bytes: observationsBytes,
      observations_ratio: observationsRatio,
      observations_row_count: observationsRowCount,
    };
    if (observationsRatio > 0.1) {
      result.warning = 'NFR3_BREACH';
      result.message =
        'Observations exceed 10% of DB size — ADR should be re-opened per decision matrix';
    }
    return { success: true, data: result };
  },
});
```

### Preload Addition

```typescript
// In src/main/preload/system.ts — add to systemAPI object:
storageStats: () => ipcRenderer.invoke('kg:system:storageStats'),
```

### Project Structure Notes

- No new files needed beyond the test file — `systemHandlers.ts` and `system.ts` (preload) are modified in place.
- `window.d.ts`: add `storageStats` to the existing `system` object declaration in `KGApi`.
- Update the IPC contract snapshot: run `npx vitest run tests/unit/architecture/ipc-contract-integrity.test.ts --update`.

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md` §"Story 40.4"
- System handlers: `src/electron/handlers/migrated/systemHandlers.ts`
- System preload: `src/main/preload/system.ts`
- window.d.ts KGApi: `src/renderer/src/types/window.d.ts`
- IPC contract snapshot: `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`
- `dbstat` virtual table: https://www.sqlite.org/dbstat.html

> **Reconciliation note (2026-11-15):** this story shipped on dev in PR #487 (merged 2026-06-01, commit `1d698fe56`). The tasks above are checked against that implementation, which deviates from the skeleton as recorded below. The skeleton/test path in the Dev Notes are historical.

## Dev Agent Record

### Agent Model Used

claude-opus-4-7 (original story draft); claude-opus-5-5 (reconciliation, PR `feature/40-4-storage-stats-reconcile`)

### Debug Log References

- `npx vitest run tests/unit/handlers/storageStats.test.ts tests/unit/handlers/systemHandlers.test.ts tests/unit/architecture/ipc-contract-integrity.test.ts` — 3 files, 54 tests passed; IPC contract snapshot unchanged.

### Completion Notes List

- **AC1** — met (PR #487). `kg:system:storageStats` registered in `src/electron/handlers/migrated/systemHandlers.ts`; logic in `src/electron/handlers/migrated/storageStats.ts` (`readStorageStats` → `computeStorageStats`). Total = `PRAGMA page_count * page_size`; `observations_bytes` = `dbstat SUM(pgsize)` (not `payload` as the Dev Notes said — `pgsize` counts the full pages the table occupies, which is what the ratio against total pages needs); `observations_row_count` = `COUNT(*) FROM observations`.
- **AC2** — met. Exposed in `src/main/preload/system.ts` and wired at `src/main/preload.ts` as `window.kg.storageStats()`, not `window.kg.system.storageStats()` (AC wording corrected). Reconciliation PR adds the renderer type: `StorageStatsResult` in `src/renderer/src/types/kg-api-core.d.ts` and `storageStats` at the top level of `KGApi` in `src/renderer/src/types/window.d.ts`. Fields are snake_case because the preload passes the IPC result through untransformed.
- **AC3** — met. `computeStorageStats` adds `warning: 'NFR3_BREACH'` and the specified message only when ratio strictly exceeds `NFR3_RATIO_THRESHOLD = 0.1`; exactly 10% does not warn (tested).
- **AC4** — met. No UI consumes the channel.
- **AC5** — met. `tests/unit/handlers/storageStats.test.ts` (normal, breach, exact threshold, empty DB/observations) and `tests/unit/handlers/systemHandlers.test.ts` "kg:system:storageStats Handler (Story 40.4)" (under 10%, breach, DB unavailable, query throws). The Dev Notes path `tests/unit/electron/handlers/` was never used.
- **Rate limit (Dev Notes)** — was missing in PR #487; the reconciliation PR adds `rateLimit: { maxRequests: 30, windowMs: 60000 }` to the registration. Not asserted in a test: `tests/unit/handlers/helpers/handlerTestKit.ts` forbids config-echo tests.
- Schema stays `undefined` (no params), not `z.object({})` from the skeleton.

### File List

PR #487: `src/electron/handlers/migrated/storageStats.ts`, `src/electron/handlers/migrated/systemHandlers.ts`, `src/main/preload/system.ts`, `src/main/preload.ts`, `tests/unit/handlers/storageStats.test.ts`, `tests/unit/handlers/systemHandlers.test.ts`, `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`, `docs/05-implementation/40-4-observation-storage-growth-guard/`.

Reconciliation PR: `src/electron/handlers/migrated/systemHandlers.ts` (rate limit), `src/renderer/src/types/kg-api-core.d.ts`, `src/renderer/src/types/window.d.ts`, this story file, `_bmad-output/implementation-artifacts/spec-40-4-observation-storage-growth-guard.md`.
