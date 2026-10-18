# Contract-check report — Story 11-3 per-record interaction timeline

**Source:** `docs/05-implementation/2026-10-18-record-timeline/contract-sketch.md` (plus `frame.md`)
**Checked:** 2026-10-18
**Mode:** first audit, non-interactive. **Framework:** BMAD v6 repo. Slice docs follow the repo's `docs/05-implementation/<date>-<topic>/` precedent.
**source_class:** non-confidential (internal design doc, no personal data)

| ID     | Statement                                                                       | Tag          | Verification                                        |
| ------ | ------------------------------------------------------------------------------- | ------------ | --------------------------------------------------- |
| AC-001 | Events are ordered by `(occurred_ms DESC, kind ASC, id ASC)`                    | → fact       | integration test (node-db)                          |
| AC-002 | The timeline merges the interaction, meeting, note, field_update and merge sources | → fact       | integration test                                    |
| AC-003 | `kinds` filters the events; omitted or empty means all kinds                    | → fact       | integration test                                    |
| AC-004 | Pages are disjoint and their union is complete; the last page has `next_cursor: null` | → fact       | property test (integration)                         |
| AC-005 | Input schema bounds: `limit` 1..100, default 25                                 | → fact       | unit test (schema)                                  |
| AC-006 | A bad cursor returns `INVALID_CURSOR`                                           | → fact       | unit test                                           |
| AC-007 | An unwired service returns `SERVICE_UNAVAILABLE`                                | → fact       | unit test (handler)                                 |
| AC-008 | A calendar interaction and its Meeting appear as a single event                 | → fact       | integration test                                    |
| AC-009 | Soft-deleted relations and entities are excluded                                | → fact       | integration test                                    |
| AC-010 | Malformed JSON never throws                                                     | → fact       | integration test                                    |
| AC-011 | Mixed timestamp formats share one time axis; unparseable timestamps are skipped | → fact       | integration test                                    |
| AC-012 | The ADR-0048 `field_update` keys are exposed, with missing keys returned as null | → fact       | integration test                                    |
| AC-013 | Merge events carry the count, the source names and `is_undone`                  | → fact       | integration test                                    |
| AC-014 | The Activity tab has kind toggles with `aria-pressed`                           | → fact       | RTL test                                            |
| AC-015 | Month and year markers appear in the list                                       | → fact       | RTL test                                            |
| AC-016 | Load more pages through the timeline                                            | → fact       | RTL test                                            |
| AC-017 | A note event shows the note's full text                                         | → fact       | RTL test                                            |
| AC-018 | Each source query is index-backed                                               | → fact       | performance gate (`EXPLAIN QUERY PLAN` integration) |
| AC-019 | No migration; the IPC contract snapshot gains only `kg:timeline:get`            | → fact       | contract diff check                                 |
| AC-020 | `contact_interactions` reads are limited to non-content columns                 | → fact       | unit test (repository)                              |
| —      | AD-5: the bridge converts keys                                                  | → commentary | architecture rationale                              |
| —      | The `julianday` precedent in `ObservationRepository`                            | → commentary | rationale                                           |
| —      | "synchronous invoke"                                                            | → delete     | implementation detail, covered by AC-007            |

## Totals

- **20 facts:** 11 integration tests, 4 RTL tests, 3 unit tests, 1 performance gate and 1 contract diff check
- **2 commentary**
- **1 deleted**

## Red flags

- **missing-audit-claim:** the slice is read-only, so this is accepted as N/A. Review confirms there is no INSERT, UPDATE or DELETE in the new repository or service.
- **Draft-ADR dependency:** AC-012 reads the ADR-0048 shape, and that ADR is still `Proposed`. The reader is defensive; re-check it when the ADR is accepted.

> Gap: the HTML companion (softcom-render) was not generated. This markdown report is canonical.

The cleaned contract is the sketch itself, since every line in it is a fact or a stated rationale. Next step: beat 3, red tests.
