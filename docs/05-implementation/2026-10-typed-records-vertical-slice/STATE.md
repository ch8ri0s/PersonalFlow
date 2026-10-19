# Loop state — typed records vertical slice

```yaml
slice: 2026-10-typed-records-vertical-slice
frame: ./frame.md
status: in-progress # 1a PR #982 open; 1b PR open (stacked)
source_class: non-confidential
owner: Olivier Schaer
tribe: none
```

## Budget consumed (against frame.md § 2a)

| Metric        | Cap       | Consumed            | Remaining |
| ------------- | --------- | ------------------- | --------- |
| engineer_days | 3         | ~1 (slice 1a)       | ~2        |
| tokens        | 2_000_000 | not metered (gap)   | —         |
| iterations    | 40        | 1 run               | 39        |

## Facts ledger

Canonical: `facts.yaml`. Slice 1a owns AC-001..AC-060.

| ID             | Fact (short)                           | Proof (test file)                                                               | State |
| -------------- | -------------------------------------- | ------------------------------------------------------------------------------- | ----- |
| AC-001..AC-005 | satellite tables, clean down()         | `tests/unit/database/migrations/20261018100000-typed-records.test.ts`           | green |
| AC-010..AC-014 | per-type codec, fail closed            | `tests/unit/services/kg/records/attributeCodec.test.ts`                         | green |
| AC-020..AC-022 | attribute create / list / option       | `tests/unit/services/kg/records/AttributeDefinitionService.test.ts`             | green |
| AC-030..AC-035 | value write + field_update + emission  | `tests/unit/services/kg/records/AttributeValueService.test.ts`, `tests/unit/electron/handlers/registerRecordsHandlerGroup.test.ts` | green |
| AC-036         | custom field history                   | `tests/unit/services/kg/records/RecordsAndViews.test.ts`                        | green |
| AC-040..AC-046 | fail-closed filter compiler            | `tests/unit/services/kg/records/FilterCompiler.test.ts`                         | green |
| AC-050..AC-052 | records query, views                   | `tests/unit/services/kg/records/RecordsAndViews.test.ts`                        | green |
| AC-053         | view survives reopen                   | `tests/integration/records/saved-view-persistence.test.ts`                      | green |
| AC-060         | merge carry-over                       | `tests/integration/kg/merge-attribute-carry-over.test.ts`                       | green |

## In progress

- Nothing; both slices are at open PRs awaiting review and ADR acceptance.

## Completed this slice

- 1a backend contract → `feature/typed-records-1a-backend`, PR #982.
- 1b UI → `feature/typed-records-1b-ui` (stacked on 1a): AC-042a, AC-070..AC-074 green in `tests/unit/renderer/records/*`, `tests/unit/components/ContactTable/VirtualizedContactTable.test.tsx`.

## Escalated to humans

- ADR-0047 and ADR-0048 are Proposed (PR #975); accept before merging 1a.
- Observations composite index `(entity_id, observation_type, observed_at DESC)` owned by roadmap item 3.
- Follow-ups not in 1a: merge undo of carried values, export of custom values, delete-impact counts, Agent Surface read tools, history read-through of merged contacts (ADR-0048 §5), p95 ≤ 150 ms filter budget test.

## Lessons learned

- 2026-10-18: `createIPCClient` joins namespace and method with one colon — one client per deeper channel family (MEMORY.md).
- 2026-10-18: `EntityMergeService.ts` is at the 500-line cap; fold new merge steps into an existing helper call (MEMORY.md).

## Run log

- 2026-10-18 · run 1 · facts red→green: 32 · outcome: PR #982 opened for 1a
- 2026-10-18 · run 1 · facts red→green: 6 (1b) · outcome: PR opened for 1b, stacked on #982
