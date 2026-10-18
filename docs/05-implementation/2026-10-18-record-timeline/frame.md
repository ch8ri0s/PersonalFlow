# Frame — Story 11-3: per-record interaction timeline

> One slice. One Frame doc. Max one page. Framed non-interactively from
> Story 11.3 [spec][_bmad-output/planning-artifacts/epics/epic-11-relationship-intelligence.md#L74-L102]
> and replica M4 [spec][docs/attio-recon:replica/architecture.md#L24,L310-L328].

**Tribe:** PersonalFLOW _(personal CRM, local-first desktop)_

**Gaps (surfaced, not invented):**

> Gap: ADR-0048 (the `field_update` payload shape) is still `Proposed`, and no code on `dev` writes `field_update` yet. This slice only **reads** that shape, defensively, and tests it with seeded rows. If the ADR's shape changes on acceptance, the reader changes with it.
> Gap: replica/architecture.md lists `in_list` and Task events as timeline sources. Neither the `in_list` relation type nor the `Task` entity kind exists on `dev` (checked against `RelationType` and `ENTITY_KINDS` on 2026-10-18). The task brief says to include them only "if they exist", so they are left out. The kind list can be extended later.

---

## 1. Outcome

On a contact's page, a PersonalFLOW user opens the **Activity** tab and sees one newest-first timeline. It merges that contact's emails and calendar interactions, meetings, notes, field changes and merges. Each item shows a type icon and a date, and the list has month and year markers. The user can switch each kind on or off, load older items page by page, and open a note to read its full text.

## 2. Appetite

2 engineer-days. Re-Frame trigger: the end of day 2. If that happens, ship the read model plus IPC alone and move the tab to the next slice.

### 2a. Loop budget

```yaml
loop_budget:
  engineer_days: 2
  max_tokens: 3_000_000
  max_iterations: 60
  wall_clock: '1 Bolt / 8h'
  reframe_trigger: 'end of day 2'
  on_breach: escalate
```

## 3. No-gos

- **Accessibility:** the kind toggles are real `<button aria-pressed>` elements, and every icon-only control has an `aria-label`. Enforced by RTL tests querying `getByRole('button', { name, pressed })`.
- **Privacy:** no message subject, body or email address is added to `contact_interactions` reads (that table stores none, per Story 55.4), and nothing new is logged. Enforced by a repository test asserting the returned columns.
- **Audit trail:** the slice is read-only, so it adds no write path. Enforced by `git diff` showing no INSERT, UPDATE or DELETE in the new repository or service files.
- **Domain conformance:** soft-deleted relations and entities (`is_current = 0` or `deleted_at` set) are excluded, and a calendar interaction that duplicates a linked Meeting appears once. Enforced by integration tests on real SQLite.
- **Performance:** each source query is filtered by the contact id on an existing index and capped at `limit + 1` rows. The page limit is at most 100, enforced by Zod. Enforced by a schema test and an `EXPLAIN QUERY PLAN` integration assertion.
- **Backward compatibility:** no migration and no change to any existing channel. Enforced by `git diff --stat src/database/migrations/` being empty and by the IPC contract snapshot diff adding exactly one channel.
- **Defensive reads (slice-specific):** malformed JSON in `observations.data`, `entities.properties` or `merge_history.source_entity_ids` never throws. Enforced by an integration test seeding malformed rows (memory `sqlite-json-functions-raise-not-degrade`).
- **Concurrent edit boundary (slice-specific):** the `ContactDetail` header is not touched, because item 4a edits it concurrently. Enforced by `git diff --stat` touching only `ContactDetailTabs.tsx` among the ContactDetail files.

## 4. Out of scope

- `in_list` and Task events, which have no relation type or entity kind on `dev`.
- Merge read-through, meaning showing the history of contacts merged into this one, as described in ADR-0048 decision 5.
- "Log activity" manual entry (the S14 log call or meeting).
- The record preview side panel (M10) and the Company record timeline UI. The service accepts any `entity_id`, but only the Contact tab ships.
- The composite index `idx_observations_entity_type_observed`. Under ADR-0048 decision 6 it ships with the first `field_update` writer.

## 5. Open questions (resolved in the contract)

- Mixed timestamp formats across sources (`…Z` ISO, `YYYY-MM-DD HH:MM:SS`, date-only all-day meetings): normalise to epoch milliseconds in SQL with `julianday`. The precedent is the `ObservationRepository` ordering.
- How meetings and calendar interactions are deduplicated: drop the calendar `contact_interactions` row whose `source_ref` equals the `externalId` of a Meeting the contact `participated_in`.

---

## Squad

- **Slice owner:** Olivier Schaer
- **Contract pair (beat 2):** Claude (agent) + Olivier (PR review)
- **Date:** 2026-10-18
