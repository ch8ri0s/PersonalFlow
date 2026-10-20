# Loop state — Story 11-3 per-record interaction timeline

```yaml
slice: 11-3-record-timeline
frame: ./frame.md
status: shipped # PR open against dev; a human merges
source_class: non-confidential
owner: Olivier Schaer
tribe: PersonalFLOW
```

## Budget consumed (against frame.md § 2a)

| Metric        | Cap       | Consumed | Remaining |
| ------------- | --------- | -------- | --------- |
| engineer_days | 2         | ~0.5     | ~1.5      |
| tokens        | 3_000_000 | ~360_000 | ~2_640_000 |
| iterations    | 60        | ~45      | ~15       |

## Facts ledger

`facts.yaml` is canonical. All twenty facts, AC-001 through AC-020, are green on local runs. Each one is mapped to its test in the PR body.

## Escalated to humans

- **ADR-0048 is still `Proposed`.** The `field_update` reader follows its shape, but reads it defensively.
- **`in_list` and Task events are deferred.** Neither type exists on `dev`.
- **Possible calendar-sync defect, outside this slice.** On the KG harness, `EntityService.createEntity('Meeting', { name, properties })` is rejected with "Meeting title is required, Meeting start_time is required". That is the shape `CalendarSyncService` uses. This needs verifying against the running app.

## Lessons learned

- 2026-10-18: Meeting rows come in two property shapes. Calendar `MeetingProperties` uses `startAt`/`externalId`. The EntityService path validates `title`/`start_time` and snake-cases data keys, so `externalId` is stored as `external_id`. The reader accepts every variant. Recorded in `MEMORY.md`.

## Run log

- 2026-10-18 · run 1 · the slice was framed and the contract checked.
- 2026-10-18 · run 2 · red→green: 20 facts · the PR is open.
