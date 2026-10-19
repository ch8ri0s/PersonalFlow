# Contract-check report — typed records vertical slice

Source: `contract.md` (this folder) · checked 2026-10-18 · `source_class: non-confidential` · framework: BMAD v6 repo, slice docs placed under `docs/05-implementation/` as the orchestrator asked [commentary].

Canonical ledger: `facts.yaml`. HTML companion not rendered in this headless run [gap].

| ID              | Statement (short)                                                   | Tag          | Verification                         |
| --------------- | ------------------------------------------------------------------- | ------------ | ------------------------------------ |
| AC-001..AC-004  | four satellite tables with the design CHECKs and indexes             | → fact       | migration unit test on real SQLite   |
| AC-005          | additive migrations, clean down()                                    | → fact       | contract diff check (up→down→up)     |
| AC-010..AC-014  | per-type codec, other types fail closed                              | → fact       | unit test                            |
| AC-020..AC-022  | attribute create / list / option upsert                              | → fact       | unit test + handler schema test      |
| AC-030..AC-035  | value write, field_update history, no-op, clear, rollback, emission  | → fact       | unit test (recording change sink)    |
| AC-036          | custom-field history reader                                          | → fact       | unit test                            |
| AC-040..AC-046  | fail-closed filter compiler                                          | → fact       | schema validator + unit test + sast  |
| AC-050..AC-052  | records query, view create/list/update                               | → fact       | unit test (real SQLite)              |
| AC-053          | view persists across reopen                                          | → fact       | integration test (node-db)           |
| AC-060          | merge carry-over                                                     | → fact       | integration test (node-db)           |
| —               | boundary / direction paragraph                                       | → commentary | context only                         |
| —               | "Not in this contract" list                                          | → commentary | mirrors frame.md § 4                 |

## Totals

- 32 facts (unit 27, node-db integration 2, schema validator 1, contract diff 1, sast 1 shared with AC-041)
- 2 commentary · 0 deleted

## Red flags

- `missing-accessibility-claim` — owned by the UI slice; frame no-go names the check.
- `missing-performance-claim` — the ADR-0047 p95 ≤ 150 ms budget is deferred; follow-up needed.
- `missing-privacy-claim` — "values never logged" is a frame no-go, not an AC; code review only here.

Handoff: cleaned doc is `contract.md` itself (already AC-tagged). Next: decompose with `softcom-slice`, then ship.
