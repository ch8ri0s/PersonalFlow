---
title: 'Cancelled meetings and deleted contacts stop counting as last interaction (DW-54, DW-55)'
type: 'bugfix'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '14f548d610fa2f90a8a47750d26bc9cccd5282f7'
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/src/repositories/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** When a calendar event is cancelled upstream, calendar sync soft-deletes the Meeting but leaves its `contact_interactions` rows, so every attendee keeps the never-held meeting as their "last interaction" (contact-list sort column `entities.last_interaction_at`, relationship score, gap analysis, reconnect ranking, and an orphan interaction row in the record timeline) (DW-54). Separately, `ContactInteractionRepository.getLatestInteraction` returns rows for soft-deleted contacts because it never checks the contact is current (DW-55; the merge half was already fixed by DW-59).

**Approach:** On a cancelled event, calendar sync removes the calendar interaction rows carrying that event's `source_ref` and recomputes `last_interaction_*` for each affected contact, inside the existing per-event flow. `getLatestInteraction` only answers for a current, non-deleted contact.

## Boundaries & Constraints

**Always:** Recompute uses the existing `recomputeLastInteraction` (same newest-row pick as the 55.5 backfill). Only rows with `source = 'calendar'` and the cancelled event's `source_ref` are removed — Gmail, manual and MCP rows are never touched. Repository methods stay transaction-participating (no internal try/catch). Removal runs whether or not the Meeting was already known locally, so a cancellation always clears matching rows. A failure removing one event's interactions is logged and does not abort the sync pass (same best-effort policy as `recordAttendeeInteractions`).

**Never:** No schema change. No change to the `participated_in` relation lifecycle, to merge/undo re-homing, or to the record timeline query. No historical cleanup of rows left by past cancellations — **decision 2026-11-22 (Olivier): forward-only**; no migration, since one cannot tell a cancellation from a hand-deleted or merged-away Meeting. No change to `GapRollupRepository.getLatestInteractions` (its only consumer already restricts to the live contact population).

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                                                                | Expected Output / Behavior                                                                                                              | Error Handling       |
| --------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Cancel known meeting              | Meeting M (externalId E) with calendar rows for contacts A, B; event E arrives `isCancelled` | M soft-deleted; rows (A,calendar,E) and (B,calendar,E) gone; A's and B's `last_interaction_at` = their next-newest row, or NULL if none | N/A                  |
| Cancel, other sources newer/older | A has a Gmail row newer than E                                                               | A's `last_interaction_at` stays the Gmail row                                                                                           | N/A                  |
| Cancel unknown meeting            | No local Meeting for E, but stray calendar rows with ref E exist                             | Rows removed, contacts recomputed, `outcome.cancelled` unchanged                                                                        | N/A                  |
| Cancel with nothing recorded      | No rows with ref E                                                                           | No-op                                                                                                                                   | N/A                  |
| Removal throws                    | DB error deleting rows for E                                                                 | Warning logged, pass continues with next event, cursor still saved                                                                      | logged, not rethrown |
| Latest for deleted contact        | Contact soft-deleted (`is_current = 0` / `deleted_at` set) with rows                         | `getLatestInteraction` returns `null` (both bounded and unbounded forms)                                                                | N/A                  |
| Latest for live contact           | Current contact with rows                                                                    | Unchanged result, still an index seek                                                                                                   | N/A                  |

</frozen-after-approval>

## Code Map

- `src/repositories/ContactInteractionRepository.ts` -- add `removeBySourceRef(source, sourceRef): string[]` (DELETE … RETURNING contact_id, distinct ids); add the current-contact guard to both `getLatestInteraction` queries (`EXISTS` on `entities` by PK, `is_current = 1 AND deleted_at IS NULL`, keeps the `idx_contact_interactions_latest` seek). Reuse `recomputeLastInteraction` as-is.
- `src/repositories/ContactInteractionRepository.types.ts:34` -- `InteractionRecorderLike` is the narrow write port shared by the Gmail workflow and calendar sync; do NOT widen it (would force every Gmail mock to grow). Add `CalendarInteractionStoreLike extends InteractionRecorderLike` with `removeBySourceRef` + `recomputeLastInteraction`, and type `CalendarSyncService` deps `interactionRepo` (`CalendarSyncService.ts:68`) with it. The concrete repository already satisfies both.
- `src/plugins/calendar-core/CalendarSyncService.ts:173-185` -- cancellation branch of `processEvent`; add a private `clearCancelledInteractions(event)` mirroring `recordAttendeeInteractions` (no-op without `interactionRepo`, try/catch + `logger.warn`).
- `src/repositories/RecordTimelineRepository.ts:94-112` -- read-only reference: the timeline already hides calendar rows whose Meeting is current; after the fix the cancelled meeting's row disappears from the timeline too. Do not change.
- `src/services/kg/intelligence/gapRollup.ts:85-120`, `GapRollupRepository.ts:80-81` -- read-only: rollup is restricted to `CONTACT_POPULATION_SQL`, so no change.
- `tests/unit/repositories/ContactInteractionRepository.test.ts`, `tests/unit/plugins/calendar-core/CalendarSyncService.interactions.test.ts` -- existing suites to extend. `tests/integration/kg/merge-interactions.test.ts` is the real-SQLite precedent for an integration case.

## Tasks & Acceptance

**Execution:**

- [x] `src/repositories/ContactInteractionRepository.types.ts` -- add `CalendarInteractionStoreLike` -- calendar sync needs removal + recompute without widening the Gmail port.
- [x] `src/repositories/ContactInteractionRepository.ts` -- add `removeBySourceRef`; guard `getLatestInteraction` -- DW-54 storage op, DW-55 read guard.
- [x] `src/plugins/calendar-core/CalendarSyncService.ts` -- on `isCancelled`, remove the event's calendar rows and recompute each returned contact, best-effort -- DW-54.
- [x] `tests/unit/repositories/ContactInteractionRepository.test.ts` -- real-SQLite cases for `removeBySourceRef` (only matching source+ref, distinct contact ids) and the deleted-contact guard (bounded + unbounded) -- matrix rows 1-4, 6-7.
- [x] `tests/unit/plugins/calendar-core/CalendarSyncService.interactions.test.ts` -- cancellation known/unknown meeting calls remove + recompute per contact; removal throwing is logged and the pass continues -- matrix rows 1, 3, 5.
- [x] `tests/integration/kg/calendar-cancel-interactions.test.ts` -- real SQLite end to end: record two attendees' meeting, cancel it through `CalendarSyncService`, assert rows gone and `entities.last_interaction_at` falls back to the older Gmail row / NULL -- AC 1.

**Acceptance Criteria:**

- Given a synced meeting recorded as two contacts' latest interaction, when its event comes back cancelled, then neither contact's `last_interaction_at` (contact list) nor `getLatestInteraction` reports that meeting.
- Given the fix, when the full suite and gates run, then `npm run typecheck`, `npm run lint`, affected unit + integration tests pass and diff coverage on changed lines is ≥ 80%.

## Implementation Notes

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap; verification-gap filed no gaps):

| #   | Finding                                                                                                 | Verdict     | Evidence                                                                                                                                                                                                                                                                                                                                                         | Route  |
| --- | ------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Cancellation in one account wipes rows another connected account still holds live (shared `externalId`) | medium      | Google gives invitees' copies the same event id and reports a removed attendee's copy as cancelled; rows are keyed `('calendar', externalId)` with no account, and the clear runs even when this account never held the Meeting                                                                                                                                  | patch  |
| 2   | Removal sends no relationship-score signal                                                              | low         | Only `recordInteraction` calls `emitContactInteractionInserted`; the nightly pass heals the score within 24 h, but every cancellation leaves it stale until then                                                                                                                                                                                                 | patch  |
| 3   | Fake recorder `rows` widened to `protected` with no subclass                                            | low         | `CalendarSyncService.interactions.test.ts:26`; direct revert                                                                                                                                                                                                                                                                                                     | patch  |
| 4   | Delete + recompute not atomic; a recompute failure is never repaired                                    | low         | Both are sequential statements on one connection; a recompute failure after a successful delete needs an I/O error between them. Rejected: unlikely, fix adds transaction plumbing to the port                                                                                                                                                                   | reject |
| 5   | Full-table scan in `removeBySourceRef` (no `(source, source_ref)` index)                                | low         | True (indexes lead with `contact_id`), cost is one scan per cancelled event; an index needs a migration the spec rules out. Rejected                                                                                                                                                                                                                             | reject |
| 6   | Guard predicate (`is_current` + `deleted_at`) differs from writers (`is_current` only)                  | false       | Every soft delete sets both (`EntityLifecycleService.ts:75,88`, `EntityBatchService.ts:394,407`) and restore clears both, so no reachable row splits them                                                                                                                                                                                                        | reject |
| 7   | `GapRollupRepository.getLatestInteractions` lacks the guard                                             | false       | Its only consumer (`gapRollup.ts:85-120`) maps rows onto `getContacts()`, restricted by `CONTACT_POPULATION_SQL`                                                                                                                                                                                                                                                 | reject |
| 8   | Cancelled recurring series master leaves instance rows                                                  | false       | Both connectors deliver expanded instances: Google `singleEvents=true` (`GoogleCalendarConnector.ts:381`), Graph `calendarView/delta`; each cancelled occurrence arrives with its own id                                                                                                                                                                         | reject |
| 9   | Graph `@removed` with a non-delete reason clears a held meeting                                         | maybe-false | Existing code already soft-deletes the Meeting on any `@removed` (`MicrosoftCalendarConnector.ts:150-163`); calendarView delta windows are fixed at the initial request, so a past occurrence does not leave the view. To settle: a Graph trace of `@removed.reason` on a rescheduled occurrence. If true it is low (the occurrence did not happen at that time) | reject |
| 10  | `source` typed `string` in the port                                                                     | low         | Matches the existing `RecordInteractionInput.source: string`; calendar only passes `'calendar'`. Rejected: no reachable misuse                                                                                                                                                                                                                                   | reject |
| 11  | Integration gaps: re-sync after restore, merged-away contact                                            | low         | Restore re-records through the unchanged `ON CONFLICT DO NOTHING` insert; `is_current = 0` is covered by the repository guard unit test. Rejected                                                                                                                                                                                                                | reject |
| 12  | Ledger entries not closed                                                                               | false       | Closing DW-54/DW-55 is part of shipping this change, done before the PR                                                                                                                                                                                                                                                                                          | reject |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/repositories/ContactInteractionRepository.test.ts tests/unit/plugins/calendar-core` -- expected: all pass
- `npx vitest run tests/integration/kg/calendar-cancel-interactions.test.ts tests/integration/kg/merge-interactions.test.ts` -- expected: all pass
