## Contract-check report — 40-2 contract.md

Framework: BMAD v6 story, native engine. `source_class: non-confidential`. gbrain lookup: not run (headless). Checked 2026-10-18.

| ID | Statement | Tag | Verification method / Note |
| --- | --- | --- | --- |
| AC-001 | Both Y sites write through `writeEntityWithAudit`; the helper opens no transaction | → fact | unit test (inventory guard: Y-row files call the helper) + unit test (no `beginTransaction`/`withTransaction` from the helper) |
| AC-002 | N changed fields → N `field_update` rows with the ADR-0048 `data` shape | → fact | unit test, real SQLite, deep-equal on `data` |
| AC-003 | Rollback when the observation insert fails, and when the entity update fails after inserts | → fact | unit test, real SQLite + `TransactionManager` |
| AC-004 | `idx_observations_entity_type_observed` exists; the history query plan uses it with no temp B-tree | → fact | unit test (migration + `EXPLAIN QUERY PLAN`) |
| AC-005 | p95 ≤ 5 ms on the 40.1 harness with audit proven on | → fact | performance gate |
| AC-006 | No backfill | → fact | unit test (row count before/after `up()`) |
| AC-007 | A normalised no-op emits zero rows | → fact | unit test |
| AC-008 | Only Contact/Company audited; Integration writes zero rows | → fact | unit test (privacy no-go) |
| AC-009 | `source` default `'system'`, pass-through, `'user'` at two IPC entry points | → fact | unit tests |
| AC-010 | `dedupe_keys` excluded | → fact | unit test |
| AC-011 | Epic and story text match the contract and cite the 40.1 doc and the 5 ms budget | → fact | unit test (inventory guard) |

### Totals

- 11 facts (10 unit test, 1 performance gate), 0 commentary, 0 deleted.

### Red flags

- `adr-not-accepted`: the contract binds to ADR-0048, which is **Proposed** (PR #975). Owner Olivier. Recorded as frame Gap 1 and in the PR body.
- The universal six are all covered: audit (AC-002/003), privacy (AC-008), performance (AC-005), backward compatibility (AC-009, optional `source`), domain conformance (AC-002 shape), accessibility N/A (no UI).
- The HTML companion was not generated in this headless run; the markdown is canonical.
