---
title: '49-3 Profile Gaps panel in the contact profile'
type: 'feature'
created: '2026-10-16'
status: 'done'
baseline_commit: '27cbb16a0bd7199f9e1e5f80108897df7fd6fb46'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/49-3-profile-gaps-panel-in-the-contact-profile.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-49-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 49.1's per-contact gap analysis has no surface: the contact profile shows what the graph knows, never what it is missing or what to do about it.

**Approach:** One read-only IPC channel, a typed client method, a `useProfileGaps` hook and a `ProfileGapsPanel` on the profile's Information tab. Each gap is localized from `gap_type` and `days_since` and has one action that opens an existing edit control. The story file's AC1–AC12 are the acceptance contract; its three Open Questions are decided (`focusField` on `ContactModal`; `LinkCompanyDialog` for company and orphan gaps; one page-level `LinkCompanyDialog`, its open state lifted to `pages/ContactDetail.tsx`).

## Boundaries & Constraints

**Always:**

- Story AC1–AC12 as written, including the AC4 action table.
- Snake_case to camelCase only in `intelligenceDirectClient`; the preload passes through.
- `useTranslation()` for every string, `en.json` and `fr.json` both; severity as text plus icon; `gapType` React keys; `DialogDescription` on any dialog touched.
- Refetch after every action launched from the panel, plus `kg:change` for this contact.
- `check:components` reports no new violation; new callbacks reach `ContactDetailTabs` as one `profileGapActions` prop.

**Never:**

- Render backend `description` or `recommendedAction`; say "verified" in gap copy.
- A `staleness_days` field anywhere on the renderer path (the schema is strict `{ entity_id }`).
- A new edit form, a new profile tab, dismiss/snooze (49.4), or any DB write.
- Re-sort or recompute severity in the renderer.

## I/O & Edge-Case Matrix

| Scenario        | Input / State                                             | Expected Output / Behavior                                                      | Error Handling                           |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------- |
| Gaps present    | `success: true`, several gaps                             | Localized items in received order, one action each                              | N/A                                      |
| Orphan          | List contains `orphan`                                    | Other gaps nested under the orphan item                                         | N/A                                      |
| Complete        | `success: true, data: []`                                 | "Profile is complete" with icon and text                                        | N/A                                      |
| Loading         | Request in flight                                         | Loading state; never "complete"                                                 | N/A                                      |
| Failure         | Failed result, `SERVICE_UNAVAILABLE`, or thrown invoke    | Error state with Retry calling `refetch`; never "complete"                      | Retry                                    |
| Live change     | `kg:change` for this contact, or a panel action completes | Recompute; `aria-live` announces only appeared/resolved gaps; first load silent | Stale or other-contact responses dropped |
| Focus           | A gap resolves and its item unmounts                      | Focus to next item's action, else the heading                                   | N/A                                      |
| Never contacted | `stale_interaction` with `daysSince: null`                | "No recorded interaction" copy                                                  | N/A                                      |

</frozen-after-approval>

## Code Map

- `src/electron/handlers/migrated/intelligenceHandlers.ts:44` -- `enrichEntity` is the handler template (guard, rate limit, debug log). Add `kg:intelligence:gapAnalysis` (camelCase like its siblings); read-only, no `broadcastKgChange`.
- `src/electron/validation/intelligenceSchemas.ts`, `schemas.ts` -- strict `{ entity_id }` schema, exported as `schemas.intelligence.gapAnalysis`.
- `src/main/preload/intelligence.ts` -- passthrough `gapAnalysis`.
- `src/renderer/src/ipc/operations/intelligenceOperations.ts`, `src/renderer/src/ipc/clients.ts` (`intelligenceDirectClient`) -- typed method and `GapSignalView`; the client's default config does both transforms.
- `src/renderer/src/types/kg-api-domains.d.ts` -- `window.kg.intelligence.gapAnalysis` declaration.
- `src/renderer/src/components/ContactIntelligence/` -- new `ProfileGapsPanel.tsx` (model on `ProfileDataPanel.tsx`), `hooks/useProfileGaps.ts`, barrel `index.ts`.
- `src/renderer/src/components/ContactDetail/ContactDetailTabs.tsx` (179 lines) -- mount in `<TabsContent value="information">` after `ContactInfoTab`.
- `src/renderer/src/components/ContactDetail/CompanyTab.tsx:105` -- current `LinkCompanyDialog` host; lift open state to `src/renderer/src/pages/ContactDetail.tsx` (238 lines) and pass it down.
- `src/renderer/src/components/ContactModal/ContactModal.tsx:45` -- `ContactModalProps`; add optional `focusField: 'email' | 'phone' | 'linkedinUrl'` (`initialStep` at :73 stays deprecated).
- `src/renderer/src/hooks/domain/useUnifiedData.ts:278` -- `dataService.subscribe(entityType, cb)` pattern.
- `tests/unit/handlers/intelligenceHandlers.test.ts`, `registerHandlers.test.ts` -- channel and count assertions; `node scripts/validate-ipc-contracts.cjs`.

## Tasks & Acceptance

**Execution:**

- [x] Schema, handler, handler-test updates and IPC contract validation -- story Task 1.
- [x] Preload, typed client, `GapSignalView`, type decls, client round-trip test -- story Task 2.
- [x] `useProfileGaps` with subscription, stale-response guard and delta announcements, with tests -- story Task 3 and 7.2.
- [x] `ProfileGapsPanel` (and `ProfileGapItem` if the size gate needs it) with exhaustive `Record<GapType, …>` maps, with tests -- story Task 4 and 7.1.
- [x] `focusField` on `ContactModal`; `LinkCompanyDialog` state lifted to the page; mount and `profileGapActions` wiring with refetch on every completion -- story Task 5.
- [x] `gaps.*` keys in `en.json` and `fr.json`; a test reading `en.json` for the `stale_interaction` copy -- story Task 6.
- [x] `sprint-status.yaml` and the story file -- `49-3` to `done` inside the PR.

**Acceptance Criteria:**

- Given the story's AC1–AC12, when the panel and channel ship, then each holds and has a covering test.
- Given `typecheck`, `lint`, `check:components`, `check:circular`, `validate-ipc-contracts`, when run, then they pass.

## Verification

**Commands:**

- `SKIP_REBUILD=true npx vitest run tests/unit/components/ContactIntelligence/ tests/unit/handlers/intelligenceHandlers.test.ts tests/unit/handlers/registerHandlers.test.ts tests/unit/components/ContactDetail/ tests/unit/components/ContactModal/` -- expected: all pass
- `npm run typecheck && npm run lint && npm run check:components && node scripts/validate-ipc-contracts.cjs` -- expected: exit 0

## Implementation Notes

- Task 1.3: `registerHandlers.test.ts` is unchanged — it mocks the intelligence handler module wholesale, so no assertion there counts channels. The channel lists that did change are `intelligenceHandlers.test.ts`, `intelligenceNLQueryHandler.test.ts` and the `ipc-contract-integrity` snapshot.
- `LinkCompanyDialog` host: one instance in `ContactDetailLoadedView`, open state in `useProfileGapHost` (called by `pages/ContactDetail.tsx`); `CompanyTab` takes `onLinkCompany`.
- Completion refetch: `refreshContactAndGaps` (page) bumps the panel's `refreshKey` after contact refetches (ContactModal submit, `onLinked`, note added); the inline job-title save calls `profileGapActions.onActionCompleted` via `ContactInfoTab.onFieldSaved`.
- `incomplete_role` focuses the job-title field, then opens `LinkCompanyDialog`; Radix restores focus to it on close.
- `ContactModal.focusField` focuses the first empty `[data-focus-field]` input on open; `linkedinUrl` switches the form to `full` display so the advanced LinkedIn input exists.
- `49-3` stays `in-progress` in `sprint-status.yaml` and the story file until review; flip to `done` in the PR after it.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                                                                                          | Verdict | Evidence                                                                                                              | Route          |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | blind, edge             | IPC contract snapshot lacks `kg:intelligence:gapAnalysis`; checked task claims CI is green                                                       | high    | Edge hunter reproduced `ipc-contract-integrity` failing (1 failed)                                                    | patch          |
| 2   | blind, edge             | `stale_interaction` action switches to Notes; the panel unmounts and remounts with a silent baseline, so the resolution is never announced (AC8) | medium  | Radix `TabsContent` unmounts inactive tabs (`ui/tabs.tsx:135-137`)                                                    | patch          |
| 3   | blind                   | A gap resolving while `ContactModal` or `LinkCompanyDialog` is open loses focus to `body` on close (AC11)                                        | medium  | `useGapFocusKeeper` skips rescue when focus is inside the dialog; Radix returns focus to the detached trigger         | patch          |
| 4   | blind, edge             | Identical consecutive deltas are not re-announced; `sequence` is unused                                                                          | medium  | Same text means no DOM change, so the live region stays silent                                                        | patch          |
| 5   | blind, edge             | `refreshContactAndGaps` skips the gap bump when `refetchContactDetails` rejects                                                                  | low     | Bump runs after `await`; a direct `finally` correction                                                                | patch          |
| 6   | blind, edge             | Previous contact's gaps paint under the new contact on prev/next                                                                                 | low     | Reset runs in an effect after the first render; key the panel by `contactId`                                          | patch          |
| 7   | edge                    | `kg:change` `deleted` for this contact refetches and flashes the error state                                                                     | low     | Delete broadcasts on the contact channel; skip `deleted`                                                              | patch          |
| 8   | verification-gap        | Note-added gap refetch (page wiring) untested                                                                                                    | medium  | Pre-verified: reverting `onInteractionChanged` to `refetchContactDetails` passes every test                           | patch          |
| 9   | verification-gap        | `ContactInfoTab.onFieldSaved` untested                                                                                                           | medium  | Pre-verified: deleting the call passes every test                                                                     | patch          |
| 10  | verification-gap, blind | Focus test stubs `FormVariant`; real `data-focus-field` inputs never rendered                                                                    | medium  | Pre-verified: removing the LinkedIn tag passes every test                                                             | patch          |
| 11  | verification-gap, blind | `onAddRole` relies on a derived `contact-job-title-field` id only the hook test creates                                                          | low     | No test renders `ContactInfoTab` and finds it; cover in #9's test                                                     | patch          |
| 12  | blind                   | "Single dialog" page test runs with Company tab unmounted                                                                                        | low     | A leftover `CompanyTab` instance would not be counted; assert in `CompanyTab.test`                                    | patch          |
| 13  | blind                   | `gaps.panelDescription` added but never rendered                                                                                                 | low     | Dead copy in both locales                                                                                             | patch (delete) |
| 14  | blind                   | Task 1.3 ticked though `registerHandlers.test.ts` is unchanged                                                                                   | low     | That test mocks the module wholesale; record it in Implementation Notes                                               | patch          |
| 15  | blind                   | Spec `context:` paths absolute into a temporary worktree                                                                                         | low     | Restore `{project-root}/`                                                                                             | patch          |
| 16  | blind                   | Failed revalidation replaces a valid list with the error state; failure code not logged                                                          | low     | AC7 requires the error state; logging is out of the matrix                                                            | reject         |
| 17  | blind                   | Saves send two gap requests (`kg:change` and `refreshKey`); `onFieldSaved` fires for every inline field                                          | low     | Cheap read; the explicit refetch is mandated because relation and note writes do not broadcast                        | reject         |
| 18  | blind                   | `incomplete_role` pushes a title-only user through the company dialog                                                                            | false   | `incomplete_role` means no role and no typed company and no current `works_at`; both halves are missing by definition | reject         |
| 19  | blind                   | `displayMode: 'full'` for LinkedIn instead of opening the advanced section                                                                       | low     | Works; a narrower toggle is a refinement                                                                              | reject         |
| 20  | blind                   | `epic-49-context.md` says 49.2 done while this branch's tracker says ready-for-dev                                                               | low     | Resolves when PR #962 merges; identical file on both branches                                                         | reject         |
| 21  | edge                    | Page-level dialog state survives an id change                                                                                                    | low     | Navigating requires leaving an open modal; unlikely                                                                   | reject         |
| 22  | verification-gap        | `handleNoteDeleted` does not bump the gap refresh                                                                                                | low     | Pre-existing in `useEntityNotes`; whether a contact `kg:change` covers it is unverified (maybe-false, low)            | reject         |
