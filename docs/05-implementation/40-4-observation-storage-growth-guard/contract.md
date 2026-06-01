# Contract — Story 40.4: Observation Storage Growth Guard

> Beat 2 output. This is the **gate**: every Story-40.4 acceptance line below is
> tagged `fact` (with a verification method), `commentary`, or `delete`.
> No line ships as aspiration.

## The contract (TypeScript shape — the only thing negotiated up front)

```ts
export const NFR3_RATIO_THRESHOLD = 0.1;

export interface StorageStats {
  total_db_bytes: number;        // PRAGMA page_count * page_size
  observations_bytes: number;    // dbstat SUM(pgsize) WHERE name='observations'
  observations_ratio: number;    // observations_bytes / total_db_bytes (0 when total=0)
  observations_row_count: number;
  warning?: 'NFR3_BREACH';       // present iff ratio > NFR3_RATIO_THRESHOLD
  message?: string;              // present iff warning present
}
```

Channel: `kg:system:storageStats` (no params). Returns `ServiceResult<StorageStats>`.

## Acceptance scenarios (Gherkin)

```gherkin
Feature: Observation storage growth guard (kg:system:storageStats)

  Scenario: Normal usage reports stats without a warning
    Given observations occupy 5% of the database
    When kg:system:storageStats is called
    Then total_db_bytes, observations_bytes, observations_row_count are numeric
    And observations_ratio is 0.05
    And no warning field is present

  Scenario: Breach reports an NFR3 warning
    Given observations occupy 12% of the database
    When kg:system:storageStats is called
    Then observations_ratio is 0.12
    And warning equals "NFR3_BREACH"
    And message mentions the 10% threshold

  Scenario: Exactly at threshold is not a breach
    Given observations occupy exactly 10% of the database
    When kg:system:storageStats is called
    Then no warning field is present

  Scenario: Empty observations table
    Given there are zero observations
    When kg:system:storageStats is called
    Then observations_bytes is 0 and observations_row_count is 0
    And observations_ratio is 0 (no divide-by-zero)
    And no warning field is present

  Scenario: Preload exposure
    Given the preload bridge is loaded
    Then window.kg.storageStats() invokes channel "kg:system:storageStats"
```

## Contract-check (the gate)

| # | Acceptance line (epic-40 / Story 40.4) | Tag | Verification method |
| - | --- | --- | --- |
| 1 | Handler `kg:system:storageStats` returns `{total_db_bytes, observations_bytes, observations_ratio, observations_row_count}` | **fact** | unit test `readStorageStats` + handler test assert all four numeric fields |
| 2 | Computed from `dbstat` (+ `pragma page_count*page_size` fallback for total) | **fact** | `readStorageStats` uses `PRAGMA page_count/page_size` for total and `dbstat` for observations; dbstat availability verified empirically (see Verified facts) |
| 3 | `observations_ratio > 0.10` ⇒ `{warning:'NFR3_BREACH', message:'…10%…'}` | **fact** | `computeStorageStats` breach test asserts warning + message |
| 4 | Callable via DevTools `window.kg.system.storageStats()` | **commentary → corrected** | manual gate; **corrected to `window.kg.storageStats()`** — see Drift note. Verifiable: preload exposes `storageStats` invoking the channel |
| 5 | Future settings/admin panel can consume the handler; this story adds **no UI** | **fact** (scope guard) | diff touches zero `src/renderer/` files |
| 6 | Unit tests for normal / breach / empty cases | **fact** | `tests/unit/handlers/storageStats.test.ts` |

**No-go coverage:** accessibility (N/A, no UI) · privacy (no egress) · audit (read-only) ·
domain conformance (shape tested) · performance (≤3 statements) · backward-compat (additive) — all carry checks in `frame.md`.

## Drift note (THE NON-NEGOTIABLE — fixed in the same commit)

The epic's AC #2 specifies the DevTools path `window.kg.system.storageStats()`.
Against the real codebase, `window.kg.system` is **a function** (the
`kg:system:operation` caller in `src/main/preload/system.ts`), not a namespace
object — so that exact path cannot hold. Reconciled by exposing
**`window.kg.storageStats()`** and recording the correction here in the same
commit as the implementation. The verifiable fact (preload exposes a method
that invokes `kg:system:storageStats`) is preserved; only the access path moved.

## Verified facts (Beat 4 — all green)

- [x] `dbstat` virtual table available in the bundled `better-sqlite3` build
      (empirically confirmed: `SUM(pgsize)` returned bytes for a seeded table).
- [x] `storageStats.test.ts` red before impl (module-not-found), green after — 6 tests.
- [x] Handler-level tests (normal / breach / db-unavailable) green in `systemHandlers.test.ts`.
- [x] IPC channel snapshot reconciled — diff is exactly `+ "kg:system:storageStats"`.
- [x] `npm run typecheck` green · `npm run lint` green (repo-wide).
- [x] Drift fixed same-commit: AC #2 path corrected `window.kg.system.storageStats()` → `window.kg.storageStats()`.
