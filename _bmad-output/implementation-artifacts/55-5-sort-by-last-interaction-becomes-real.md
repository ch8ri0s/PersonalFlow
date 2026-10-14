# Story 55.5: "Sort by Last Interaction" Becomes Real

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to sort contacts by when I last interacted with them,
so that the existing UI affordance stops lying.

**Epic context:** Epic 55 "Freshness Cockpit." The contact list already offers "sort by last interaction" and `contact_list_cache` already has `last_interaction_date` / `last_interaction_type` columns — but the cache rebuild hardcodes `NULL as last_interaction_date` (`ContactListService.ts:121-122`), so the sort silently orders on NULLs. Story 55.4 created durable, idempotent interaction records (`contact_interactions`, fed by Gmail + Calendar). This story wires that data into the cache so the sort tells the truth.

**Audience:** Backend only (cache derivation + triggers + rebuild SQL). The sort UI already exists — no renderer change needed beyond confirming it works.

**The load-bearing constraint:** never-interacted contacts must sort **last**, not first. The existing `order_by:'last_interaction'` clause already uses `DESC … NULLS LAST` — the bug is purely that the column is NULL for everyone. Fix the data, and confirm ordering.

## Acceptance Criteria

1. **AC1 — Cache populated from 55.4 interaction data.** `contact_list_cache.last_interaction_date` / `last_interaction_type` are derived from the most-recent interaction for each contact (combining Story 55.4's `contact_interactions` with the existing meeting/note relation signals — see Dev Notes for the combined source). The hardcoded `NULL as last_interaction_date` / `NULL as last_interaction_type` at `ContactListService.ts:121-122` are replaced with real derivations. (FR-AR30)

2. **AC2 — Sort orders correctly, never-interacted last.** "Sort by last interaction" (`order_by:'last_interaction'`) orders most-recent-first with contacts that have no interaction at the bottom (NULLS LAST), both ascending and descending. (FR-AR30)

3. **AC3 — Incremental cache updates on new interactions.** When a new interaction is recorded (55.4), the affected contact's cache `last_interaction_date` / `last_interaction_type` updates incrementally — no full-cache rebuild, no per-message invalidation. (FR-AR30)

4. **AC4 — Full rebuild is correct too.** `refreshContactCache()` (the empty-cache rebuild path) derives the real interaction fields, so a cache reset does not re-introduce NULLs.

5. **AC5 — Type label is meaningful.** `last_interaction_type` reflects the source/kind of the latest interaction (`email` / `meeting` / `note`) so the renderer's existing `LastInteractionDate` display and tooltip render correctly.

## Tasks / Subtasks

- [ ] **Task 1 — Fix the rebuild SELECT** (AC: 1, 4, 5)
  - [ ] 1.1 `src/services/kg/contacts/ContactListService.ts` `refreshContactCache()` (L100-132): replace L121-122 `NULL as last_interaction_date` / `NULL as last_interaction_type` with correlated subqueries selecting the MAX interaction across the combined source (Dev Notes): most-recent `occurred_at` from `contact_interactions` UNIONed with `participated_in`(Meeting)/`has_note`(Note) relation dates, and its corresponding type.
- [ ] **Task 2 — Incremental maintenance** (AC: 3)
  - [ ] 2.1 On `contact_interactions` INSERT, update the contact's cache row's `last_interaction_date` / `last_interaction_type` (a `AFTER INSERT ON contact_interactions` trigger, mirroring the existing `trg_contact_cache_interaction_insert` pattern from `20260609000000-fix-contact-list-cache-triggers.ts`), OR have 55.4's `recordInteraction` update the cache in the same call. Pick ONE; document.
  - [ ] 2.2 Ensure the existing relation triggers (`trg_contact_cache_interaction_insert`, `trg_contact_cache_relation_delete`) and the new one compute the SAME combined "latest interaction" so meeting/note and email agree — factor the subquery consistently. New migration `20260709000000-contact-cache-interaction-from-interactions.ts`.
- [ ] **Task 3 — Verify sort** (AC: 2)
  - [ ] 3.1 Confirm `buildOrderClause()` `last_interaction` case (`ContactListService.ts:327`) still uses `DESC … NULLS LAST`; no change expected — add a test proving order with mixed populated/NULL rows.
- [ ] **Task 4 — Tests** (AC: 1–5)
  - [ ] 4.1 Rebuild test: seed contacts with `contact_interactions` (gmail email) + a meeting relation; `refreshContactCache()` populates the real MAX date/type; a contact with none stays NULL.
  - [ ] 4.2 Sort test: `order_by:'last_interaction'` DESC → most-recent first, NULLs last; ASC → oldest first, NULLs last.
  - [ ] 4.3 Incremental test: recording a newer interaction bumps the cache date without a full rebuild; an older interaction does NOT move it back.
  - [ ] 4.4 Type test: latest email → `last_interaction_type = 'email'`; latest meeting → `'meeting'`.
  - [ ] 4.5 Regression: existing meeting/note-derived `last_interaction_date` behavior (tests 45-49 referenced in `20260609000000`) still passes — email is additive, not a replacement of the note/meeting signal.

## Dev Notes

### Previous Story Intelligence (Story 55.4, and 55.2/55.3)

- **55.4** created `contact_interactions (contact_id, source, interaction_type, occurred_at, source_ref)` with a UNIQUE `(contact_id, source, source_ref)` and an `(contact_id, occurred_at DESC)` index, plus `getLatestInteraction(contact_id)`. This story reads that as the primary interaction source. **55.4 Open Q1** asked whether calendar recency flows through `contact_interactions` or stays on the existing `participated_in`→trigger path — resolve that jointly: this story's combined-source subquery must match whatever 55.4 decided (if calendar is in `contact_interactions`, don't also count `participated_in` for recency or you double-source; if calendar stays on `participated_in`, combine both).
- **55.3** already taught `refreshContactCache()` to derive a cache column (`last_verified_at`) from a base table and added a maintenance mechanism — mirror that exact approach here for `last_interaction_date`. The reconnect ranker (**55.2**) reads `contact_list_cache.last_interaction_date`; once this story populates it, 55.2's ranking upgrades from verification-only to verification+interaction automatically.

### Current state (READ FIRST) — the cache is maintained in THREE places

1. `src/services/kg/contacts/ContactListService.ts` `refreshContactCache()` — the "simplified" `INSERT…SELECT` rebuild, fires only when the cache is empty; hardcodes NULLs at L121-122 (the epic's exact cite). **Fix here.**
2. DB triggers (`src/database/migrations/20260609000000-fix-contact-list-cache-triggers.ts`) — `trg_contact_cache_interaction_insert` (AFTER INSERT on `relations` for `participated_in`/`has_note`) and `trg_contact_cache_relation_delete` already derive `last_interaction_date`/`type` from `participated_in`(Meeting)/`has_note`(Note) relations. **Extend to also consider `contact_interactions`.**
3. `src/services/kg/cache/EntityCacheService.ts` `recalculateActivityFields()` (L217-248) — another derivation (MAX over `participated_in`/`has_note` → Meeting/Call/Note). **Keep consistent** — whatever combined formula you adopt, apply it here too, or these three paths will disagree (a known source-of-truth hazard).

- Sort: `buildOrderClause()` L320-334, `last_interaction` case at L327 (`ORDER BY last_interaction_date DESC NULLS LAST, name ASC`). `order_by` union in `src/types/kg/entity.types.ts:141` already includes `'last_interaction'`.
- Renderer display (no change): `src/renderer/src/hooks/domain/useLastInteraction.ts`, `src/renderer/src/components/shared/LastInteractionDate.tsx` consume `lastInteraction: {date, type}`.

### The combined "latest interaction" source (decide + apply everywhere)

`last_interaction_date` = MAX over the union of:

- `contact_interactions.occurred_at` (Gmail email; calendar meeting IF 55.4 routes it here), and
- `participated_in`→Meeting and `has_note`→Note relation dates (existing behavior) — **minus** whatever 55.4 moved into `contact_interactions` to avoid double-source.
  `last_interaction_type` = the type of that MAX row (`email`/`meeting`/`note`).
  Apply this SAME expression in all three maintenance sites (rebuild SELECT, triggers, `EntityCacheService`). Recommend extracting it as a documented SQL snippet reused verbatim.

### Why the affordance "lies" today (evidence)

`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6: "`contact_list_cache` has `last_interaction_date` and a 'sort by last interaction' option, but the cache rebuild hardcodes `NULL as last_interaction_date` (`ContactListService.ts:121-122`)." O-4: "Feed `last_interaction_date` from Gmail + Calendar (columns already exist) … un-stubs 'sort by last contacted'."

### Naming / conventions

- snake_case SQL throughout the cache layer. No renderer naming change (display already reads the cache field via the transform).

### What this story does NOT do

- ❌ Does NOT create interaction data — 55.4 owns `contact_interactions`.
- ❌ Does NOT add a new sort option — `'last_interaction'` already exists; this story makes it truthful.
- ❌ No new UI, no job-change hints (55.6).

### Project Structure Notes

CREATE:

- `src/database/migrations/20260709000000-contact-cache-interaction-from-interactions.ts` (trigger + any backfill of the cache column from `contact_interactions`)
- Tests (rebuild, sort, incremental, type, regression)

UPDATE:

- `src/services/kg/contacts/ContactListService.ts` (L121-122 derivations)
- `src/services/kg/cache/EntityCacheService.ts` (`recalculateActivityFields` — keep combined formula consistent)
- (if not via trigger) 55.4's interaction repository to touch the cache incrementally

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.5" (L833-845); FR-AR30 (L82).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-4, Appendix (`ContactListService.ts:121-122`).
- Existing trigger reference: `src/database/migrations/20260609000000-fix-contact-list-cache-triggers.ts` (tests 45-49 for interaction triggers).
- MEMORY.md → "Fix shipped migrations forward, not in place"; "Two entity row transformers differ in shape"; "Test-setup CREATE TABLE masks missing prod migrations"; "kg.entity.get returns flat camelCase Contact".

## Open Questions for Architect (resolve before merging the story PR)

1. **Combined-source definition (joint with 55.4 Open Q1).** Exactly which sources contribute to `last_interaction_date`: `contact_interactions` only, or `contact_interactions` ∪ meeting/note relations? Must be settled so the three maintenance sites use one formula and calendar isn't double-counted.
2. **Maintenance mechanism.** Trigger on `contact_interactions` INSERT vs. 55.4's repo updating the cache directly. Trigger is DB-authoritative and symmetric with the existing interaction triggers — recommend the trigger.
3. **`EntityCacheService` vs. `ContactListService` — which is authoritative?** Two cache services exist. Confirm which actually maintains the live cache in production so the fix lands where it matters (and the other is kept consistent to avoid drift).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
