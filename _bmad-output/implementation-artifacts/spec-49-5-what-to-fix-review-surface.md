---
title: '49-5 What to Fix review surface'
type: 'feature'
created: '2026-10-16'
status: 'done'
baseline_commit: 'aed71b3038e7955468dfbfd4791e98e7557784fa'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/49-5-what-to-fix-review-surface.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-49-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Gaps are visible one contact at a time (49.3); nothing lets the user spend a few minutes fixing the most impactful records across the base.

**Approach:** A prioritized, paginated "What to Fix" list of contacts with open gaps, built from the same single bulk pass as the 49.2/49.4 rollup (so it shares rules and suppression), shown as a tab on the Re-check Queue page with a Dashboard deep-link. Decided by Olivier: placement is that tab plus deep-link, no rail item; AC6 (MCP `weekly-review` parity) ships pending until Story 32.8. The story file's AC1–AC5 and AC7–AC12 are the contract; AC13 is a post-Epic-85 follow-up recorded, not built.

## Boundaries & Constraints

**Always:**

- One data path: extend `computeGapRollup`'s pass to also yield each contact's suppressed, open `GapSignal[]`; the rollup counts and the review list come from it. Order and page in memory.
- Ordering (AC1): highest severity, then open-gap count, then `last_interaction_at` (nulls last), then `entity_id`; gaps within a contact keep `analyze` order. Relationship strength is a runtime probe returning absent today (AC2).
- `missing_linkedin` listed only with a role or typed company, via `gapPresence`; a contact whose only open gap is filtered is omitted and the gap does not count (AC4).
- 50 contacts per page (bounded `page`/`page_size`), never `staleness_days`, never `include_dismissed`.
- Inline actions reuse the 49.3 action targets and 49.4 dispositions; recompute that contact after an action or a `kg:change` for it; `aria-live` deltas; a failed action or recompute keeps the item with an error.
- i18n en+fr, backend strings never rendered, severity as text plus icon, stable keys, typed client is the only case transform.

**Never:**

- Per-contact `gapAnalysis` across the base; a second gap or suppression rule; a new rail item or route group; copy equating `stale_interaction` with reconnect or verification staleness; the MCP prompt change (32.8).

## I/O & Edge-Case Matrix

| Scenario      | Input / State                                    | Expected Output / Behavior                                   | Error Handling                  |
| ------------- | ------------------------------------------------ | ------------------------------------------------------------ | ------------------------------- |
| Ordered page  | Mixed base, more than 50 contacts with open gaps | Page 1 has 50 in AC1 order; page 2 continues without overlap | N/A                             |
| Ties          | Same severity and count                          | `last_interaction_at` desc, nulls last, then `entity_id` asc | N/A                             |
| Suppressed    | All of a contact's gaps dismissed or snoozed     | Contact absent                                               | N/A                             |
| LinkedIn rule | Only `missing_linkedin`, no role or company      | Contact absent; with a role, listed                          | N/A                             |
| Parity        | Any listed contact                               | Its gap set equals per-contact `gapAnalysis` (suppressed)    | Test failure is a parity bug    |
| Inline fix    | Action resolves a gap                            | Contact recomputed, moves or leaves; delta announced         | Failure keeps item, shows error |
| Empty         | No open gaps                                     | All-clear state                                              | N/A                             |
| Failure       | Backend fails                                    | Error with retry; never all-clear                            | Retry                           |

</frozen-after-approval>

## Code Map

- `src/services/kg/intelligence/gapRollup.ts` (`computeGapRollup`, loop at ~91, `applyGapSuppression` at ~114) -- factor the per-contact loop so it also returns `{ entity_id, display_name, last_interaction_at, gaps }` rows; `gapRollup` keeps its output unchanged.
- `src/services/kg/intelligence/gapPresence.ts` -- `hasRole`, `hasTypedCompany` for AC4.
- `src/services/kg/intelligence/InsightsService.ts`, `IntelligenceServiceFacade.ts`, `IntelligenceService.types.ts` -- `gapReview({ page, page_size })` in `safeExecute`; display name from the contact row the pass already loads.
- `src/electron/handlers/migrated/intelligenceHandlers.ts`, `src/electron/validation/intelligenceSchemas.ts`, `src/main/preload/intelligence.ts`, `src/renderer/src/ipc/operations/intelligenceOperations.ts`, `kg-api-domains.d.ts` -- `kg:intelligence:gapReview` (camelCase like `gapAnalysis`/`gapDisposition`); update the IPC contract snapshot and `intelligenceNLQueryHandler.test.ts` channel list.
- `src/renderer/src/pages/ReCheckQueue.tsx` (148 lines) -- add tabs: the existing verification list and "What to Fix"; keep its testids.
- `src/renderer/src/pages/Dashboard.tsx:89` -- staleness tile pattern; add a separate tile deep-linking to the What to Fix tab, copy distinct from staleness.
- `src/renderer/src/components/ContactIntelligence/ProfileGapItem.tsx` (`gapDescriptionKey`, item rendering), `ProfileGapDispositionControls.tsx`, `hooks/useGapDispositions.ts`, `hooks/useProfileGaps.ts` -- reuse; extract shared presentation only if markup would duplicate.
- `src/renderer/src/components/ContactDetail/useProfileGapHost.ts` -- the 49.3 action host (ContactModal with `focusField`, page-level `LinkCompanyDialog`); host the same dialogs on the Re-check Queue page for the selected contact. `stale_interaction` deep-links to the contact's Notes tab.
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`, `tests/unit/handlers/intelligenceNLQueryHandler.test.ts` -- channel lists that must include the new channel.

## Tasks & Acceptance

**Execution:**

- [x] Backend: per-contact rows from the shared pass, `gapReview` with AC1/AC2/AC4/AC5, facade, types -- story Task 1 (1.2/1.3 superseded by the shared pass).
- [x] IPC channel, schema, preload, typed client, decls, snapshot -- story Task 2.
- [x] Renderer: Re-check Queue tab, `useGapReview`, inline actions and dialogs host, Dashboard deep-link tile, i18n -- story Task 3.
- [x] Tests covering every matrix row, plus a real-SQLite parity test against per-contact `gapAnalysis` and a 10,000-contact page build within 2 s -- story Task 5.1–5.3.
- [x] Record AC6 as pending on 32.8 and AC13 as the post-Epic-85 re-check in the story's Completion Notes.
- [x] `sprint-status.yaml` and the story file -- `49-5` to `done` inside the PR; `epic-49` stays `in-progress` while AC6 waits on 32.8.

**Acceptance Criteria:**

- Given story AC1–AC5 and AC7–AC12, when the surface ships, then each holds with a covering test.
- Given the full unit suite, `typecheck`, `lint`, `check:components`, `check:circular`, `validate-ipc-contracts`, when run, then they pass.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run` -- expected: all pass
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular && node scripts/validate-ipc-contracts.cjs` -- expected: exit 0

## Implementation Notes

- `evaluateContactGaps` in `gapRollup.ts` is the shared pass; `computeGapRollup` and `computeGapReview` (`gapReview.ts`) both consume it.
- Added an optional `focus_entity_ids` request field (1–50 ids): the page then carries `focus`, one `{ entity_id, item }` per id (item null once it has no listed gap), from the same pass. The renderer coalesces recompute requests and `kg:change` events for ~250 ms into ONE load with all ids, then announces each contact's delta (AC7); a disposition's write and its own broadcast cost one load. Paging bounds live in `src/shared/gapReviewLimits.ts`, used by both the schema and `computeGapReview`. Strict schema otherwise unchanged (no `staleness_days`, no `include_dismissed`).
- Review follow-up: the page number lives in the URL (`?tab=what-to-fix&page=N`); a failed page change keeps the list with a retry; the Undo bar is held at list level so it survives its row leaving; display names fall back to the first email.
- `GapRollupRepository.getContacts` also selects `entities.name` (display-name fallback after `properties.display_name`, before first + last name).
- `incomplete_role` opens `LinkCompanyDialog` on this surface (the 49.3 inline job-title field exists only on the profile). `ContactDetail` honours `?tab=notes` for the `stale_interaction` deep link.

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                                                                                                                         | Verdict | Evidence                                                                                     | Route                                            |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1   | blind, edge      | A `kg:change` batch touching several listed contacts: each recompute supersedes the last, so only one contact's delta is announced (AC7)                                        | medium  | `useGapReview` shares one `requestSeq`; superseded calls return `null`                       | patch (`focus_entity_ids[]`, one coalesced load) |
| 2   | blind, edge      | No coalescing: each action and `kg:change` reruns the whole-base pass on main; a disposition triggers two; fast fixing trips the 60/min rate limit and shows false errors (AC8) | medium  | Settle path plus broadcast; handler `rateLimit` 60/min                                       | patch                                            |
| 3   | edge             | Superseded recompute leaves a stale `pendingCause`                                                                                                                              | medium  | `if (!data) return true` keeps the cause                                                     | patch                                            |
| 4   | edge             | `kg:change` `deleted` for a listed contact announces "all gaps fixed"                                                                                                           | low     | Delete arrives on the contact channel                                                        | patch                                            |
| 5   | blind            | Undo bar unmounts with a row whose last gap was dismissed or snoozed                                                                                                            | medium  | Notice lives inside the row                                                                  | patch (hoist to list level)                      |
| 6   | blind            | `useListFocusKeeper` refocuses the heading after the user left the list (`relatedTarget` null)                                                                                  | medium  | Flag only cleared on a non-null outside target                                               | patch                                            |
| 7   | blind            | 49.3 move-focus-to-next-gap dropped (`registerAction`/`onActionFocus` noop)                                                                                                     | low     | Focus jumps to the list heading after a resolved gap                                         | patch                                            |
| 8   | blind, edge      | Concurrent edit actions on two contacts race; late `getDetail` opens the wrong modal; updates after unmount                                                                     | medium  | Single `openingFor`, no request sequence                                                     | patch                                            |
| 9   | blind, edge      | `failedAction` alert sticks after a later success                                                                                                                               | low     | Cleared only on next `runAction`                                                             | patch                                            |
| 10  | edge             | A failed page change or refetch hides the loaded list behind the error state                                                                                                    | low     | `catch` sets status `error` unconditionally                                                  | patch                                            |
| 11  | blind, edge      | No busy state while paging; double click requests twice                                                                                                                         | low     | Status stays `ready`                                                                         | patch                                            |
| 12  | blind            | Page bounds differ (schema 100,000 vs service `MAX_SAFE_INTEGER`), wrong comment, page size defined twice                                                                       | low     | Direct corrections; derive paging from the response                                          | patch                                            |
| 13  | blind            | Unnamed contacts show identical "Unnamed contact"; sibling tab falls back to email                                                                                              | low     | `displayNameOf` drops the email fallback                                                     | patch                                            |
| 14  | edge             | Page lost when returning from a contact                                                                                                                                         | low     | Page not in the URL                                                                          | patch                                            |
| 15  | edge             | Tab switch drops other search params                                                                                                                                            | low     | `setSearchParams` replaces all params                                                        | patch                                            |
| 16  | edge             | `?tab=notes` ignored when `ContactDetail` instance is reused                                                                                                                    | low     | Read once at mount; one-line effect                                                          | patch                                            |
| 17  | blind            | `groupGaps`/`announceKeys` exported from a component module                                                                                                                     | low     | Fast Refresh boundary and circular-import risk                                               | patch (move to `gapPresentation.ts`)             |
| 18  | verification-gap | Action map tested for 3 of 7 gap types                                                                                                                                          | medium  | Pre-verified: remapping LinkedIn, phone, role or orphan passes every test                    | patch                                            |
| 19  | blind            | AC6 and AC13 follow-ups not in `deferred-work.md`; Task 2.1 names the old channel; spec paths absolute                                                                          | low     | Doc corrections                                                                              | patch                                            |
| 20  | blind            | Dashboard count runs a full pass on mount and never refreshes                                                                                                                   | low     | Remounts on return to the Dashboard; cost bounded by the 2 s budget                          | reject                                           |
| 21  | edge             | Changes to unlisted contacts do not refresh totals or order                                                                                                                     | low     | A refetch per unrelated change would multiply full passes; next action or reload corrects it | reject                                           |
| 22  | edge             | A future `strengthOf` returning NaN or throwing                                                                                                                                 | false   | No strength implementation exists; the probe returns null                                    | reject                                           |
| 23  | blind            | 2 s perf test is wall-clock and seeds no dispositions                                                                                                                           | low     | The shared pass is measured with dispositions and merge chains in `gapRollupParity` (49-4)   | reject                                           |
| 24  | blind            | No analytics events for the new tab and tile                                                                                                                                    | low     | Not in the story's intent; page view already tracked                                         | reject                                           |
