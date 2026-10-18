# Contract — Story 40.1: Call-Site Inventory & Latency Baseline

> Beat 2 output for slice `40-1-entity-write-inventory`. Source ACs:
> [spec][_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md#Story 40.1], restated against the code (see frame.md gaps 1-5).

## Artifacts

| Artifact | Path |
| --- | --- |
| Inventory + baseline + budget doc | `docs/05-implementation/40-1-entity-write-inventory/inventory.md` |
| Inventory drift guard (unit, PR gate) | `tests/unit/architecture/entity-write-inventory.test.ts` |
| Latency harness (node-db perf, nightly) | `tests/performance/entity-update-latency.perf.test.ts` |
| Full-migration-chain DB helper | `tests/helpers/migratedDatabase.ts` |
| Budget constant shared with 40.2 | `tests/performance/utils/entityWriteBudget.ts` (`NFR1_P95_BUDGET_MS`) |

## Acceptance criteria

- **AC-1** The inventory has one row per `src/` (non-test) file that writes `entities.properties` (single- or multi-line `UPDATE entities … SET … properties =`, or a dynamic `SET ${…}` clause on `entities`), with columns `file:line | enclosing function | called-by chain (top 2) | emit? (Y/N)`. Verify: guard test scans `src/` and fails on any writer file missing from the table.
- **AC-2** Every `N` row has a one-line justification. Verify: guard test asserts each `N` row's justification cell is non-empty.
- **AC-3** A harness seeds ≥ 16,000 entities through the real migration chain and calls `EntityServiceFacade.updateEntity` 1,000 times on randomly sampled contacts, measuring p50/p95/p99 wall-clock latency. Verify: perf test asserts `db_entity_count >= 16000` and `sample_size === 1000`, and prints the five columns.
- **AC-4** The inventory records the measured `p50_ms`, `p95_ms`, `p99_ms`, `sample_size`, `db_entity_count`. Verify: guard test asserts a results table with those five column headers is present.
- **AC-5** The inventory states `NFR1 budget = <N> ms p95` with a one-sentence rationale, and `<N>` equals `NFR1_P95_BUDGET_MS`. Verify: guard test parses the line and compares it with the constant.
- **AC-6** Story 40.2's epic text links this doc and cites the budget number. Verify: guard test asserts the epic file's Story 40.2 section contains the inventory path and the budget number. (Delivered by slice 40-2, which edits the epic AC text; asserted there.)

## Not verifiable here (commentary)

> Commentary: whether the budget is "defensible" is a review judgment. The rationale sentence states the arithmetic so a reviewer can check it.
