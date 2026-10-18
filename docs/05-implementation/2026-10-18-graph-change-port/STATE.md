# Loop state — 80-1 graph-change port

```yaml
slice: 80-1-graph-change-port-with-after-commit-delivery
frame: ./frame.md
status: in-progress
source_class: non-confidential
owner: Olivier
tribe: PersonalFLOW (local-first desktop)
```

## Budget consumed (against frame.md § 2a)

| Metric        | Cap | Consumed | Remaining |
| ------------- | --- | -------- | --------- |
| engineer_days | 2   | 0.5      | 1.5       |
| iterations    | 40  | 1        | 39        |

## Facts ledger

Canonical: `./facts.yaml` (AC-001..AC-014). Status is updated when the slice ships.

## Escalated to humans

- G1: two pre-existing `electron` imports under `src/services/**` stay as listed lint exceptions until those services move.

## Run log

- 2026-10-18 · run 1 · framed, checked, shipping to PR
