# Story 49.5: "What to Fix" Review Surface

Status: done

Open Questions 1–3 decided 2026-10-16 (see below): Re-check Queue tab plus Dashboard deep-link; reuse the 49.2/49.4 bulk pass; AC6 ships pending until Story 32.8.

Amended 2026-10-15: re-derived from the amended epic after the Epic 49 review (PR #955). It now follows `epic-49-profile-gap-analysis.md` § "Story 49.5" and § "49.1 as shipped — decisions binding on 49.2–49.5". The 2026-07-06 draft is superseded, including its importance proxy, its "VIP" ordering, its new nav item and its `contacts_missing_info` parity claim.

## Story

As a user,
I want a prioritized, base-wide list of open gaps,
so that I can spend a few minutes improving my most impactful records.

**Epic context:** This is the last story of Epic 49 (FR-GA7). Story 49.1 built per-contact `gapAnalysis` (shipped). Story 49.2 builds the graph-wide `gapRollup()` with `total` and `open` counts per type. Story 49.4 adds dismiss and snooze, applied inside `GapAnalysisService`. This story assembles them into one prioritized, paginated review list. Dismissed and snoozed gaps are excluded, and inline actions update the list live. The surface must fit into the Epic 55 freshness surfaces rather than compete with them. Its data source must also match the MCP `weekly-review` prompt once Story 32.8 lands.

**Depends on:** Stories 49.1 (done), 49.2, 49.4, and Story 32.8 for the MCP parity criterion (AC6). Story 32.8 is `backlog` and has no story file yet. AC6 is the only criterion blocked on it. The rest of the story can ship first, and AC6 is then verified when 32.8 lands (see Open Question 3).

**Audience:** Full stack. One backend method that serves a prioritized, paginated base-wide list. One IPC channel. One renderer surface, placed inside an existing Epic 55 surface. The MCP prompt change only if 32.8 has landed.

## Acceptance Criteria

1. **AC1 — Ordering (FR-GA7).** Open gaps are grouped per contact. Contacts are ordered by:
   1. highest gap `severity` (high > medium > low, per "49.1 as shipped" → Severity and order);
   2. the number of **open** gaps on the contact, more first;
   3. most recent `entities.last_interaction_at`, most recent first, with nulls last;
   4. `entity_id` ascending, as the final deterministic tie-break.

   Within a contact, gaps keep the order `gapAnalysis` returns (severity, then the fixed `gap_type` order). Do not re-sort them.

2. **AC2 — Relationship strength is detected at runtime, never required.** Once Epic 11 Story 11.2 ships a relationship-strength score, it joins the ordering directly after severity. Today 11.2 is `backlog` and no strength score exists in `src/` (see Dev Notes). The ordering is then exactly AC1's four keys. No proxy (scoring composite, interaction count, VIP tag) stands in for strength. Detection is a runtime capability check and never a top-level import, so it cannot fail when Epic 11 is absent.

3. **AC3 — Dismissed and snoozed gaps are excluded.** The list draws on the suppression that 49.4 puts inside `GapAnalysisService`, through its `GapDispositionReader`. Dismissed gaps and unexpired snoozes never appear. A contact whose gaps are all suppressed does not appear at all. The renderer does not re-filter. The surface never passes `include_dismissed`.

4. **AC4 — `missing_linkedin` is listed only for contacts with a role or a typed company.** On this surface, a `missing_linkedin` gap appears only when the contact has a role (`job_title`, `title`, `current_position`) or a typed company (`company`, `company_name`, `company_id`). The `gapPresence` predicates decide this. It is a display rule of this surface only. `gapAnalysis`, the rollup and the profile panel still report it. A contact whose only open gap is a filtered `missing_linkedin` does not appear, and it does not count toward AC1's open-gap count.

5. **AC5 — Pagination.** The list shows 50 contacts per page, and pagination is stable under AC1's total order. Building a page never calls `gapAnalysis` for every contact in the base (see Dev Notes, "Ordering by open-gap count across the base").

6. **AC6 — MCP `weekly-review` parity (Design Principles 3 and 6; needs Story 32.8).** When the `weekly-review` prompt (Story 32.5, as changed by Story 32.8) surfaces gaps, it draws them from `gap-analysis`, meaning `gapAnalysis` and the rollup, with the same suppression as this surface. A parity test on a shared fixture asserts that both resolve the same set of contacts with open gaps. The `gap-analysis` tool is registered whether or not an AI provider is configured (Principle 6).

7. **AC7 — Inline actions recompute live.** An inline action on a gap opens the same edit control as the 49.3 panel (49.3's action table) or the 49.4 dismiss and snooze controls. When it completes, that contact's gaps are recomputed. Resolved gaps drop off, new gaps appear, and the contact moves or leaves the list as the order requires. An `aria-live="polite"` region announces only the change, not the whole list. A `kg:change` event for a listed contact triggers the same recompute.

8. **AC8 — A failed action keeps the item.** If an inline action fails, the gap stays in the list and an error is shown next to it. A failed recompute also keeps the last known gaps and shows an error. It never shows the all-clear state.

9. **AC9 — It fits into Epic 55, with no second queue.** The surface is embedded in, or linked from, the shipped Epic 55 freshness surfaces (see Dev Notes, "Where the surface lives"). It does not add a new top-level "needs attention" queue next to them, and it does not add a nav item outside the App Shell rail groups that Story 87.3 fixes (Open Question 1). UI copy never presents `stale_interaction` as the same signal as reconnect suggestions or verification staleness ("49.1 as shipped" → Not the reconnect definition).

10. **AC10 — Loading, error and empty states.** A loading state appears while the first page loads. An error state with retry appears if it fails. A positive all-clear state appears only on a successful empty result. All three are consistent with 49.3's panel.

11. **AC11 — i18n and a11y (NFR-GA2, NFR-GA4).** All strings are translation keys in `en.json` and `fr.json`. Gap text is localized from `gap_type` and `days_since`, as in 49.3. The backend `description` and `recommended_action` are never rendered. Severity is conveyed by text or an icon, not by color alone. The list is keyboard-navigable and action controls have accessible names. React keys are stable (`entityId`, `entityId + gapType`), never indices. The payload is snake_case in the backend and camelCase in the renderer, converted at the typed IPC client.

12. **AC12 — Product surfaces never pass `staleness_days`.** The IPC channel and the backend method use the shipped `RECENCY_HALF_LIFE_DAYS` window ("49.1 as shipped" → Threshold coupling). There is no user setting.

13. **AC13 — Re-check after Gmail retirement (Task 5.5).** After Epic 85 retires Gmail, which removes a main writer of `last_interaction_at`, re-check the `stale_interaction` rate on a real base and record the result in this story's Completion Notes or in `deferred-work.md`.

Every story also meets the epic's Definition of Done: `npm run typecheck`, `npm run lint` and the affected unit and integration tests pass, and the CI gates in `tests/CLAUDE.md` are met (diff coverage ≥ 80%, related integration).

## Tasks / Subtasks

- [x] **Task 1 — Backend: the prioritized, paginated review list** (AC: 1, 2, 3, 4, 5, 12)
  - [x] 1.1 Add `gapReview({ page, page_size = 50 })` to `InsightsService`, with a delegate on `IntelligenceServiceFacade`. It returns `ServiceResult<{ items: Array<{ entity_id; display_name; last_interaction_at; gaps: GapSignal[] }>; total_contacts; page; page_size }>`, in snake_case. It never accepts or passes `staleness_days`.
  - [x] 1.2 (Superseded by Open Question 2: the shared `evaluateContactGaps` pass.) Candidate query: reuse 49.2's set-based predicates (the same repository and the same parity test) to compute, per contact, the gap types present. Subtract active dispositions in bulk through the 49.4 `GapDispositionReader`, apply AC4's `missing_linkedin` display rule, then order by AC1 in SQL or in one bounded pass, and page. Do not call `gapAnalysis` across the base (Open Question 2 records the approach).
  - [x] 1.3 (Superseded by Open Question 2: gaps come from the same pass; parity with `gapAnalysis` is asserted in `tests/integration/kg/gapReview.test.ts`.) For the page only, call `gapAnalysis(entity_id)` (with suppression) to produce each contact's `GapSignal[]`. Assert in a test that the page's per-contact gap set equals the candidate query's set. A mismatch is a parity bug, not something to paper over.
  - [x] 1.4 Relationship strength: a runtime capability probe that adds strength to the ordering only when Epic 11.2 is present (AC2). Today it always reports absent.

- [x] **Task 2 — IPC and typed client** (AC: 5, 11, 12)
  - [x] 2.1 Add the `kg:intelligence:gapReview` handler in `src/electron/handlers/migrated/intelligenceHandlers.ts`, with a Zod schema in `src/electron/validation/intelligenceSchemas.ts` (`{ page?: number; page_size?: number }`, bounded; no `staleness_days`). Follow the IPC handler ritual in `src/electron/CLAUDE.md`.
  - [x] 2.2 Expose it through `src/main/preload/intelligence.ts` and the typed client (`src/renderer/src/ipc/operations/intelligenceOperations.ts`, `src/renderer/src/ipc/clients.ts`), converting snake_case to camelCase at the bridge (AD-5). Reuse the 49.3 gap-analysis client and the 49.4 disposition channels; do not add second copies.

- [x] **Task 3 — Renderer surface** (AC: 1, 3, 7, 8, 9, 10, 11)
  - [x] 3.1 Build the review list. Reuse 49.3's gap item rendering and action map, and 49.4's dismiss and snooze controls. Extract a shared presentational `GapItem` if `ProfileGapsPanel` and this surface would otherwise duplicate markup.
  - [x] 3.2 Place it where Open Question 1 settles (recommended: a section or tab of the Re-check Queue page, `/recheck-queue`). Do not add a rail item without an App Shell decision.
  - [x] 3.3 Add a `useGapReview()` hook that exposes `{ items, page, totalContacts, isLoading, error, refetch, recomputeContact }`. It recomputes one contact after an inline action or a `kg:change` for that contact (AC7), and keeps the item on failure (AC8).
  - [x] 3.4 An `aria-live` region announces only the delta (AC7). Add i18n keys in `en.json` and `fr.json`.

- [x] **Task 4 — MCP `weekly-review` parity** (AC: 6; only once Story 32.8 has landed)
  - [x] 4.1 (Done by Story 32.8.) Point step 4 of `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` ("Surface contacts missing key info (no email, no company, no tags)") at `gap-analysis`, as Story 32.8 Task 8.4 already plans. If 32.8 does this itself, only add the parity test.
  - [x] 4.2 (Done by Story 32.8: `tests/integration/mcp/mcp-gap-analysis.test.ts`.) Parity test: on a shared fixture, the set of contacts with open gaps from `gap-analysis` equals the set this surface lists, before AC4's display rule. Both read through `GapAnalysisService` with the same suppression.

- [ ] **Task 5 — Tests and the post-Epic-85 re-check** (AC: all)
  - [x] 5.1 Backend unit tests: every ordering key and its tie-break, strength absent today, suppression excluded, the `missing_linkedin` display rule (including a contact whose only gap is filtered), page boundaries at 50, an empty base, and a failed query returning a failed `ServiceResult`.
  - [x] 5.2 Real-SQLite integration test: the candidate query against per-page `gapAnalysis` (Task 1.3), and a 10,000-contact page build within the rollup's 2 s target from 49.2.
  - [x] 5.3 Renderer tests: ordering rendered, inline action recompute and the `aria-live` delta, failed action keeps the item, loading, error and all-clear states, keyboard, i18n keys read from `en.json` (not an identity-mocked translator), stable keys.
  - [x] 5.4 The MCP parity test (Task 4.2), when 32.8 lands.
  - [ ] 5.5 After Epic 85 retires Gmail, re-check the `stale_interaction` rate on a real base and record it (AC13).

## Dev Notes

### Binding decisions from 49.1 (shipped) and the amended epic

- **Severity and gap order** come from "49.1 as shipped". High: `orphan`, `missing_email`. Medium: `missing_company_relation`, `incomplete_role`, `stale_interaction`. Low: `missing_phone`, `missing_linkedin`. `GapAnalysisService` already sorts by severity, then by that fixed order. This surface only orders contacts.
- **Recency** for `stale_interaction` is the latest of `entities.last_interaction_at`, the newest `contact_interactions` row and owned Note `created_at` values. AC1's third sort key, however, is `entities.last_interaction_at` alone, as the epic states. It is a column with its own index (migration `20260713050000-add-entities-last-interaction.ts`), so it serves an `ORDER BY` cheaply. Do not reproduce the full recency definition in SQL for sorting.
- **Errors**: an unknown or non-Contact id is a failed `ServiceResult`, never "no gaps". A contact that vanishes between the candidate query and its page fetch is dropped from the page and logged, not shown as resolved.
- **Orphan grouping** (Principle 5): when a listed contact is an `orphan`, its field-level gaps render under the orphan item, as in 49.3.

### Ordering by open-gap count across the base

AC1's second key needs every candidate contact's **open** gap count before the first page can be cut. Calling `gapAnalysis` per contact would cost N × (up to 300 ms) and is ruled out (Principle 3, 49.2's set-based stance). The feasible approach:

1. **Gap set per contact in SQL.** 49.2's repository already needs one predicate per gap type for the rollup, with a parity test against `gapAnalysis`. Expose the same predicates as a per-contact query, for example a `UNION ALL` of `(entity_id, gap_type)` rows. That gives every contact's gap set in one set-based pass with no second definition.
2. **Suppression in bulk.** Active dispositions are few (a user dismisses or snoozes a handful of gaps). Read them all through the 49.4 `GapDispositionReader`, through a bulk method added there, and subtract them before counting. This is the same reader `GapAnalysisService` uses, so the rule is not duplicated. The continuity rule (a dismissal ends the first time the gap is absent) still lives in 49.4. The bulk read must return only dispositions that 49.4 considers active.
3. **Order, then page, then materialize.** Order by severity, open count, `last_interaction_at`, `entity_id`. Take 50. Call `gapAnalysis` only for those 50 to get the `GapSignal[]` (with `days_since`) the renderer needs. Then assert parity (Task 1.3).

If 49.2 ships the rollup as aggregate-only queries that cannot yield per-contact rows, this approach needs a 49.2 change. Open Question 2 records it, so 49.2's repository is shaped for both callers.

### Where the surface lives (Epic 55 as shipped, and the App Shell rail)

What Epic 55 actually shipped, checked on `dev` at `6c62c99b5`:

- **Staleness tile:** `src/renderer/src/pages/Dashboard.tsx` uses `useStaleContactsCount()` and links to `/contacts?stale=1`. It measures **verification** staleness (`last_verified_at`), not `stale_interaction`.
- **Re-check queue:** `src/renderer/src/pages/ReCheckQueue.tsx` at route `/recheck-queue` lists the 25 stalest contacts by `order_by: 'verification_staleness'`. It is in the SMART LISTS nav group (`components/sidebar/components.tsx`, `section: 'smartLists'`).
- **Reconnect suggestions:** the backend is `src/services/kg/relationship/EngagementSuggestionService.ts` (`suggestion_type: 'reconnect'`), with the IPC `relationship:getEngagementSuggestions` and a typed client in `intelligenceOperations.ts`. **No renderer surface shows them today.** `EngagementSuggestionsTab.tsx`, which Story 55.2 wired, was deleted in `b6c583617` (2026-07-06, dead-code audit). The epic's "reconnect suggestions" surface therefore does not exist to embed into.

Navigation is fixed by the App Shell program. Story 87.3 defines SMART LISTS as exactly Duplicates, AI Suggestions and Re-check Queue (UX-DR118), and `epic-87` is backlog. A new "What to Fix" rail item would contradict that contract, and AC9 forbids a competing queue anyway. **Recommendation (Open Question 1):** make "What to Fix" a second section or tab of the Re-check Queue page, which is already the freshness work queue. Add a Dashboard tile that deep-links into it, next to the staleness tile, labelled so the two signals are not conflated. This needs no rail change, no new route group and no App Shell amendment.

### MCP parity (AC6) and Story 32.8

- Today `weekly-review` (`src/mcp/plugins/maintenance/prompts/weeklyReview.ts`) is a static text prompt. Step 4 tells the model to "Surface contacts missing key info (no email, no company, no tags)", which is a third ad-hoc definition. It is registered ungated by `MaintenancePlugin`.
- Story 32.8 (`epics/epic-32-mcp-server.md` § "Story 32.8", backlog, no story file) creates `gap-analysis` and changes this prompt (Task 8.4). **Two of its lines contradict the amended Epic 49 and must be fixed when 32.8 is written as a story, not here:**
  - 32.8 Task 8.3 registers `gap-analysis` in an `intelligence.plugin.ts` "alongside `think`". 32.7 Task 7.5 gives that plugin `requiredServices` that include the AI provider, with a "graceful skip if AI unavailable". That would hide `gap-analysis` without an AI provider, breaking Principle 6. `src/mcp/plugins/intelligence/` does not exist yet.
  - 32.8's graph-wide AC reuses `crm-summary`'s `contacts_missing_info`. Under Principle 4 that is a separate predicate and is not reproduced.
- `ServiceContainer` (`src/mcp/types.ts`) has no `InsightsService` today, and `headlessInit.ts` does not construct one. 32.8 Task 8.2 owns that wiring, including the `GapDispositionReader` that 49.4 says the MCP container must be able to build.

### Relationship strength (AC2)

`epic-11` and `11-2-calculate-relationship-strength-score` are `backlog`. No `relationship_strength` field or strength service exists in `src/`. The 2026-07-06 draft's fallback proxy (`SuggestionScoringService` composite, interaction count, VIP tag) is dropped: the epic says the ordering is the four AC1 keys until 11.2 ships. Keep the probe a single function (for example `getRelationshipStrengthCapability()` returning `null` today), so 11.2 changes one place.

### What this story does not do

- No new gap types, and no change to the 49.1–49.4 contracts beyond the bulk disposition read (Open Question 2).
- No second suppression or counting implementation. 49.4 owns suppression and 49.2 owns the predicates.
- No `gap-analysis` MCP tool. That is Story 32.8.
- No new rail item or nav group without an App Shell decision.
- No migration, no new dependency.

### Project Structure Notes

Files to create (names indicative):

- the review list component and its `useGapReview` hook under `src/renderer/src/components/ContactIntelligence/` (next to 49.3's `ProfileGapsPanel`)
- a shared `GapItem.tsx`, if extracted from 49.3
- `tests/unit/services/kg/intelligence/gapReview.test.ts`, `tests/integration/kg/gapReview.test.ts`, and the renderer test next to the component

Files to update:

- `src/services/kg/intelligence/InsightsService.ts`, `src/services/kg/IntelligenceServiceFacade.ts`, `src/services/kg/IntelligenceService.types.ts` — `gapReview`
- the 49.2 gap repository — the per-contact gap-set query; the 49.4 `GapDispositionReader` — the bulk active-disposition read
- `src/electron/validation/intelligenceSchemas.ts`, `src/electron/handlers/migrated/intelligenceHandlers.ts` — `kg:intelligence:gapReview`
- `src/main/preload/intelligence.ts`, `src/renderer/src/ipc/operations/intelligenceOperations.ts`, `src/renderer/src/ipc/clients.ts`
- `src/renderer/src/pages/ReCheckQueue.tsx` (or wherever Open Question 1 settles), and `src/renderer/src/pages/Dashboard.tsx` for the deep-link tile
- `src/renderer/src/i18n/locales/en.json`, `fr.json`
- `src/mcp/plugins/maintenance/prompts/weeklyReview.ts`, only with or after 32.8

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md` § "Story 49.5", § "49.1 as shipped", Design Principles 3, 5 and 6
- Review: `_bmad-output/implementation-artifacts/epic-49-review-2026-10-15.md` (D11 ordering, D12 32.8 dependency and Principle 6, D16 Epic 55/83/85 overlap, D17 `missing_linkedin` noise)
- Previous stories: `49-1-*.md` (shipped), `49-2-*.md`, `49-3-*.md`, `49-4-*.md`
- Shipped code: `src/services/kg/intelligence/GapAnalysisService.ts` (`analyze`), `gapPresence.ts`, `src/services/kg/integrations/recencyConstants.ts`
- Epic 55: `epics/epic-55-freshness-cockpit.md`; `pages/Dashboard.tsx`, `pages/ReCheckQueue.tsx`, `services/kg/relationship/EngagementSuggestionService.ts`
- App Shell: `epics-app-shell-nav-rail.md` § "Story 87.3", UX-DR116 and UX-DR118
- MCP: `epics/epic-32-mcp-server.md` § "Story 32.7", § "Story 32.8"; `src/mcp/plugins/maintenance/`; `src/mcp/types.ts`

## Open Questions (resolve before the story starts)

1. ~~Placement~~ **Decided 2026-10-16 (Olivier): a tab on the Re-check Queue page (`/recheck-queue`), plus a Dashboard deep-link tile.** No rail item, no App Shell amendment.
2. ~~Per-contact gap sets and bulk suppression~~ **Decided 2026-10-16 (settled by the shipped design).** 49.2 does not use SQL predicates: `computeGapRollup` bulk-loads every contact's inputs in a constant number of queries and runs the shared `evaluateGaps` in JS, and 49.4 applies `applyGapSuppression` in the same pass. That pass already yields each contact's open, suppressed `GapSignal[]` (with `days_since`). The review list reuses it: expose the per-contact result of that one pass, order and page in memory, and keep a parity test against per-contact `gapAnalysis`. No second predicate and no per-contact `gapAnalysis` across the base. Task 1.2/1.3 and the Dev Notes' "gap set per contact in SQL" are superseded accordingly.
3. ~~32.8 sequencing~~ **Decided 2026-10-16 (Olivier): ship 49.5 with AC6 pending**, verified when Story 32.8 lands. Fix 32.8's AI-gated registration and its `contacts_missing_info` reuse when it is written as a story.

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (1M context), via bmad-build (spec `spec-49-5-what-to-fix-review-surface.md`).

### Debug Log References

### Completion Notes List

- Backend: `evaluateContactGaps` (`gapRollup.ts`) is the one bulk pass behind both the rollup counts and the review list; `computeGapRollup` keeps its output. `computeGapReview` (`gapReview.ts`) applies the AC4 `missing_linkedin` display rule through `gapPresence`, orders by AC1 in memory and pages 50 (max 100). Task 1.2/1.3 are superseded by Open Question 2: no per-contact `gapAnalysis` is called anywhere on this path. `GapRollupRepository.getContacts` now also reads `entities.name` for the display name.
- AC2: `getRelationshipStrengthCapability()` returns `null` today; a test injects a fake capability to pin that strength slots after severity.
- AC7: the request takes an optional `focus_entity_ids` (at most 50); the page then carries `focus`, each contact's entry wherever it now sits (or null), from the same pass. The renderer coalesces recomputes (inline actions, dispositions, `kg:change`) for ~250 ms into one load and announces each contact's delta; a deleted contact is refreshed silently. This field is an addition to the spec's `{ page, page_size }` contract.
- IPC: `kg:intelligence:gapReview` (strict schema: `page`, `page_size`, `focus_entity_id`; no `staleness_days`, no `include_dismissed`), preload passthrough, typed client, decls, contract snapshot and handler channel lists.
- Renderer: Re-check Queue now has two tabs (Verification, What to fix), `?tab=what-to-fix` deep-links; the Dashboard has a separate "Contacts with Profile Gaps" tile linking there. `WhatToFixList` reuses `ProfileGapItem` (new optional `idScope` for unique ids), the 49.4 `useGapDispositions` and controls per contact, and hosts `ContactModal` (`focusField`) and `LinkCompanyDialog` for the selected contact. `incomplete_role` opens `LinkCompanyDialog` (the inline job-title field exists only on the profile). `stale_interaction` deep-links to `/contacts/:id?tab=notes`; `ContactDetail` now honours `?tab=notes`.
- The Undo bar is held at list level (`useReviewDispositions`), so it survives a row whose last gap was dismissed or snoozed. The page is kept in the URL (`?tab=what-to-fix&page=N`). `groupGaps`/`announceKeys` moved to `gapPresentation.ts` and the 49.3 focus keeper to `hooks/useGapFocusKeeper.ts`, shared by both surfaces.
- AC6 (MCP `weekly-review` parity) shipped with Story 32.8 (2026-10-16): `weekly-review` step 4 calls `gap-analysis`, and `tests/integration/mcp/mcp-gap-analysis.test.ts` asserts that the contacts per-contact `gap-analysis` reports gaps for equal the graph-wide list plus exactly the `missing_linkedin`-only contact the AC4 display rule hides. Task 4 and Task 5.4 are done.
- AC13 / Task 5.5 is a post-Epic-85 follow-up: after Gmail is retired, re-check the `stale_interaction` rate on a real base and record it here or in `deferred-work.md`. Not built.

### File List

- `src/services/kg/intelligence/gapReview.ts` (new)
- `src/services/kg/intelligence/gapRollup.ts`
- `src/services/kg/intelligence/InsightsService.ts`
- `src/services/kg/IntelligenceServiceFacade.ts`
- `src/services/kg/IntelligenceService.types.ts`
- `src/repositories/GapRollupRepository.ts`
- `src/electron/handlers/migrated/intelligenceHandlers.ts`
- `src/electron/validation/intelligenceSchemas.ts`
- `src/main/preload/intelligence.ts`
- `src/renderer/src/ipc/operations/intelligenceOperations.ts`
- `src/renderer/src/types/kg-api-domains.d.ts`
- `src/renderer/src/components/ContactIntelligence/WhatToFixList.tsx` (new)
- `src/renderer/src/components/ContactIntelligence/WhatToFixContact.tsx` (new)
- `src/renderer/src/components/ContactIntelligence/hooks/useGapReview.ts` (new)
- `src/renderer/src/components/ContactIntelligence/hooks/useGapReviewActions.ts` (new)
- `src/renderer/src/components/ContactIntelligence/hooks/useReviewDispositions.ts` (new)
- `src/renderer/src/components/ContactIntelligence/hooks/useGapFocusKeeper.ts` (new, moved from `ProfileGapsPanel.tsx`)
- `src/renderer/src/components/ContactIntelligence/WhatToFixParts.tsx` (new)
- `src/renderer/src/components/ContactIntelligence/gapPresentation.ts` (new, moved from `ProfileGapsPanel.tsx`)
- `src/shared/gapReviewLimits.ts` (new)
- `src/renderer/src/components/ContactIntelligence/ProfileGapItem.tsx`
- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx`
- `src/renderer/src/hooks/domain/useGapReviewCount.ts` (new)
- `src/renderer/src/pages/ReCheckQueue.tsx`
- `src/renderer/src/pages/Dashboard.tsx`
- `src/renderer/src/pages/ContactDetail.tsx`
- `src/renderer/src/i18n/locales/en.json`, `fr.json`
- Tests: `tests/unit/services/kg/intelligence/gapReview.test.ts` (new), `tests/integration/kg/gapReview.test.ts` (new), `tests/unit/components/ContactIntelligence/useGapReview.test.ts` (new), `tests/unit/components/ContactIntelligence/WhatToFixList.test.tsx` (new), `tests/unit/hooks/domain/useGapReviewCount.test.ts` (new), `tests/helpers/gapRollupTestDb.ts`, `tests/unit/repositories/GapRollupRepository.test.ts`, `tests/unit/services/kg/IntelligenceService.test.ts`, `tests/unit/handlers/intelligenceHandlers.test.ts`, `tests/unit/handlers/intelligenceNLQueryHandler.test.ts`, `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`, `tests/unit/renderer/components/ReCheckQueue.test.tsx`, `tests/unit/pages/Dashboard.test.tsx`, `tests/unit/pages/ContactDetail.test.tsx`
