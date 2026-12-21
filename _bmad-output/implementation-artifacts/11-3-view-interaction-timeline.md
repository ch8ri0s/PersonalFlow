# Story 11.3: View Interaction Timeline

---
final_revision: f6e5aa78c4742567a0de4af04e5200291f0ffc34
---

Status: done

## Story

As a user, I want to see a visual timeline of interactions with a contact, so that I can understand the history of our relationship.

Source: [epic-11-relationship-intelligence.md § Story 11.3](../planning-artifacts/epics/epic-11-relationship-intelligence.md). Design: replica M4 (`kg:timeline:get`, `RecordTimelineService`) on `docs/attio-recon:replica/architecture.md`.

## Slice docs (Softcom Facts-First)

[`frame.md`](../../docs/05-implementation/2026-10-18-record-timeline/frame.md), [`contract-sketch.md`](../../docs/05-implementation/2026-10-18-record-timeline/contract-sketch.md), [`contract-check-report.md`](../../docs/05-implementation/2026-10-18-record-timeline/contract-check-report.md), [`facts.yaml`](../../docs/05-implementation/2026-10-18-record-timeline/facts.yaml) (AC-001..AC-020), [`STATE.md`](../../docs/05-implementation/2026-10-18-record-timeline/STATE.md).

## Acceptance criteria → proof

| Epic AC                                                           | Where it is proven                                                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opening the contact's Activity tab shows a chronological timeline | `tests/unit/pages/ContactDetail.test.tsx` "switches to the Activity tab…"; `RecordTimelineService.test.ts` "merges all five sources newest first" |
| Each kind looks different and shows a date and a description      | `ContactActivityTab.test.tsx` "shows each kind distinguished, with month markers"                                                                 |
| The timeline pages, and it can be filtered by type                | `ContactActivityTab.test.tsx` "loads the next page…" and "toggles a kind…"; `RecordTimelineService.test.ts` "paginates into disjoint pages…"      |
| A note opens to its full text                                     | `ContactActivityTab.test.tsx` "expands a note to its full text"                                                                                   |
| Month and year markers appear                                     | `ContactActivityTab.test.tsx` "shows each kind distinguished, with month markers"                                                                 |

## Deferred

- **`in_list` and Task events.** Neither the relation type nor the entity kind exists on `dev`.
- **Merge read-through** of history from contacts that were merged into this one (ADR-0048 decision 5).
- **"Log activity"** manual entry.
- **The composite observation index.** It ships with the first `field_update` writer (ADR-0048 decision 6).
