---
title: 'Story 49.3 — fix PR #963 review findings (Profile Gaps panel)'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_commit: '9a8a90c7cb7e5f36563151695512db384891ea7d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-49-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-49-3-profile-gaps-panel-in-the-contact-profile.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PR #963 (branch `feature/49-3-profile-gaps-panel`, head `9a8a90c7cb7e5f36563151695512db384891ea7d`) ships a Profile Gaps panel whose keyboard focus can drop to `<body>` on three paths (note logged, orphan resolving, focus stolen after blur), whose list is wiped by one failed background refresh, which crashes the Information tab on an unknown gap type, and whose "Add email" real-form path and i18n keys are untested. 26 findings: `scratchpad/pr963-review-findings.json` (session scratchpad).

**Approach:** Harden `useProfileGaps` (validate payload, keep the list on refetch failure, coalesce refetches, seed remounts from host memory), fix the focus keeper's three drop paths and the note-dialog return, tighten a11y ids/announcements, and add the missing real-form and real-locale tests. Commit on top of the PR branch in worktree `/Users/olivier/Projects/PersonalFlow_worktrees/epic-49-build-3`.

**Decisions (2026-10-16, Olivier):**

- **D1 Role gap — ask for the title after.** When `LinkCompanyDialog` closes after a successful link opened from the `incomplete_role` action, and the contact's job title is still empty, the inline job-title field enters edit mode with focus. No combined editor; no change to 49.1 semantics.
- **D2 Note focus — Notes tab "Add note".** When the note dialog opened from the `stale_interaction` action closes, focus lands on the Notes tab's "Add note" button (stays on the Notes tab).
- **D3 Scope — keep full spec** (~2,200 tokens accepted).

## Boundaries & Constraints

**Always:** 49.1 semantics are binding (taxonomy, severity, `staleness_days` never passed from IPC); renderer localizes from `gap_type` + `days_since`; en/fr parity; stable keys; never steal focus the user put elsewhere; no new `check:components` violation (panel file is 329 lines, component near the function limit — extract helpers rather than grow it).

**Never:** change `GapAnalysisService` or the IPC contract; add relation `kg:change` broadcasts; build a combined title+company editor; touch Story 49.4/49.5 scope.

## I/O & Edge-Case Matrix

| Scenario                                  | Input / State                                         | Expected                                                       | Error Handling                                             |
| ----------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| Unknown type                              | payload has a `gap_type`/`severity` outside the union | item dropped, `logger.warn` once, rest renders                 | —                                                          |
| Refetch fails after ready                 | list shown, next load fails                           | list stays, inline non-blocking error + Retry; focus unchanged | first load / retry-after-error still shows the error state |
| Burst of triggers                         | `kg:change` + `refreshKey` bump within one request    | one request in flight, at most one trailing request            | stale responses still dropped                              |
| Remount same contact                      | tab round-trip                                        | starts `ready` with remembered list, revalidates silently      | —                                                          |
| Orphan resolves while nested item focused | item reparents                                        | focus stays on that gap's action                               | —                                                          |
| Blurred then resolved                     | user focused a gap, clicked elsewhere, gap resolves   | focus not moved                                                | —                                                          |
| Language change                           | `t` changes, no new delta                             | no re-announcement                                             | —                                                          |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/ContactIntelligence/hooks/useProfileGaps.ts` -- `load` (:85-130): unconditional `setStatus('error')` (:108-112), no payload validation, no in-flight coalescing; remount effect (:134-139) resets to `loading`; `ProfileGapMemory` stores types only.
- `.../ContactIntelligence/ProfileGapsPanel.tsx` -- `useGapFocusKeeper` (:116-170): `lastFocused` never cleared on blur, early return when the focused type survives (:144) misses reparenting via `groupGaps` (:76-83); `focusFallback` (:159-167) ignores focus already placed inside the panel; `GapsLiveRegion` effect deps `[delta, message]` (:182-184) re-announce on `t` change; `GAP_ACTIONS` (:65).
- `.../ContactIntelligence/ProfileGapItem.tsx` -- `GAP_ICONS`/`SEVERITY_*` maps (:33-47); `descriptionId` from gap type (:83) → use `useId`; severity span not in `aria-describedby` (:96-104).
- `src/renderer/src/components/ContactDetail/useProfileGapHost.ts` -- `onAddRole` (:107-113), `onLogInteraction` (:114-118, no trigger memory), `gapMemory` (:66-77), `handleDialogCloseAutoFocus` (:83-90).
- `src/renderer/src/components/ContactDetail/ContactDetailLoadedView.tsx:231-240` -- page-level `NoteEditorDialog`; `src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx:36-47,229` -- add optional `onCloseAutoFocus` passed to `DialogContent`.
- `src/renderer/src/components/Notes/EntityNotesTab.tsx:171,186` -- "Add note" buttons (no ref/testid); `ContactDetailTabs.tsx:103` tab trigger `contact-tab-notes`.
- `LinkCompanyDialog.tsx:22-63` -- writes `changeCompany` only; `onLinked` prop. Inline title field: `[data-testid="contact-job-title-field"]` in `ContactInfoTab`.
- `ContactModal.tsx:179,198-208` + `FormVariant` -- `focusField` / `data-focus-field`; email row keys from `randomUUID` regenerated by `resetAll()`.
- `src/renderer/src/i18n/locales/{en,fr}.json` `gaps.*`.
- Tests: `tests/unit/components/ContactIntelligence/{useProfileGaps,ProfileGapsPanel}.test.ts(x)` (identity `t` mock :21-32, locale block :478-526), `tests/unit/components/ContactModal/ContactModal.focusField.real.test.tsx` (phone/linkedin only), `tests/unit/components/ContactDetail/useProfileGapHost.test.ts`, `tests/unit/pages/ContactDetail.test.tsx`. Real-locale pattern: `tests/unit/components/settings/panels/OutlookSyncSection.test.tsx:14-15,285-300` (`i18next.createInstance()` with en/fr JSON).

## Tasks & Acceptance

**Execution:**

- [x] `useProfileGaps.ts` -- filter unknown `gapType`/`severity` (log once); keep `ready` + list on refetch failure and expose a `refreshError`; single-flight with one trailing reload; memory stores full `GapSignalView[]` and seeds remount as `ready`
- [x] `ProfileGapsPanel.tsx` -- inline refresh-error + Retry when list kept; focus keeper: clear on blur, rescue focus when the focused action detached (`activeElement === body`) even if its type survived, `focusFallback` no-op when focus already inside panel; live region announces on delta only
- [x] `ProfileGapItem.tsx` -- `useId`-based ids; severity span in `aria-describedby` with sr-only "priority" context (en/fr)
- [x] `useProfileGapHost.ts` + `AddNoteDialog.tsx` + `ContactDetailLoadedView.tsx` + `EntityNotesTab.tsx` -- note-dialog close focus per D2; `incomplete_role` follow-up per D1
- [x] `ContactInfoTab.tsx` -- call `onFieldSaved` only when the saved field can affect a gap (job title / company fields)
- [x] `ContactModal`/`FormVariant` -- if the real-form email test shows focus lost to key regeneration, keep initial row keys stable across `resetAll()`
- [x] tests -- matrix rows; real-form `focusField="email"`; panel rendered with a key-recording translator asserting every requested `gaps.*` key exists in en.json and fr.json
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- entry: panel cannot see relation/company changes made outside the page (no relation `kg:change` exists; `useGraphChangeRefresh.ts:22`)

**Acceptance Criteria:**

- Given the `incomplete_role` action links a company and the job title is empty, when the dialog closes, then the inline job-title field is in edit mode with focus (D1); with a title already set, nothing extra opens.
- Given every gap type and panel state rendered, when keys are recorded, then each exists in shipped en.json and fr.json.
- Given `focusField="email"` on the real form, when the modal opens, then the first empty email input has focus.
- Given the note dialog opened from the stale gap closes, then focus is on the Notes tab "Add note" button (D2), never `<body>`.

## Implementation Notes

- **Working tree:** all edits, commands and tests run in `/Users/olivier/Projects/PersonalFlow_worktrees/epic-49-build-3` (branch `feature/49-3-profile-gaps-panel`). Do not commit or push; the orchestrator commits.
- Extracted to stay under the size gate: `useGapFocusKeeper.ts`, `ProfileGapsStates.tsx` (live region and state blocks), `hooks/profileGapPayload.ts` (payload guard). The panel went from 329 to 169 lines.
- Radix `Dialog` returns focus only to its own `DialogTrigger` (`context.triggerRef`). The page-level `LinkCompanyDialog` and edit modal have none, so closing them always dropped focus to `<body>`, even when the trigger was still mounted. `handleDialogCloseAutoFocus` now focuses a connected trigger itself. This also makes D1 work when a title is already set: focus returns to the title field.
- D1 runs in `handleDialogCloseAutoFocus`, not after the refresh. `handleCompanyLinked` (the dialog's `onLinked`) marks the link synchronously, before React commits the close, so the close focus sees it even while the close animation runs.
- D2: notes reload right after a save (`isLoadingNotes` hides "Add note"). Focus waits on the Notes tab trigger, then moves to "Add note" when the reload ends, unless the user moved it meanwhile. Both "Add note" buttons carry `data-testid="entity-notes-add-button"`.
- The `ContactModal` email row-key change was not needed. The real-form `focusField="email"` tests (an empty form, and a filled row plus an empty one) keep focus through `resetAll()`.
- Unknown gap values are logged once per hook instance per `gapType/severity` value.
- A non-empty payload that filters to empty counts as a failure: `refreshError` when a list is shown, the error state otherwise. It never shows "Profile is complete".
- Each single-flight loop owns its slot object and stops looping after unmount, so a contact switch A→B→A cannot release another loop's slot.
- A Retry button that a successful retry unmounts while it has focus hands focus to the panel heading (`RetryButton` layout cleanup in `ProfileGapsStates.tsx`).

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-16) — layers: blind-hunter (BH), edge-case-hunter (ECH), verification-gap (VG).

| #              | Finding                                                                                  | Verdict | Evidence                                                                                                                                                                                                           | Route  |
| -------------- | ---------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| BH10/ECH1/BH11 | Single-flight breaks on A→B→A; trailing request after unmount; out-of-order test removed | low     | loop 1's `finally` sees `inFlight === A` (set by loop 2) and clears it; responses stay seq-guarded, so only extra IPC calls                                                                                        | patch  |
| BH2/ECH4       | Note `pending` flag survives when no reload follows                                      | low     | `pending` set whenever the button is absent, cleared only by an `isLoadingNotes` transition                                                                                                                        | patch  |
| BH4            | Refresh-error hint not announced                                                         | low     | `GapsRefreshError` has no status/live role                                                                                                                                                                         | patch  |
| BH5            | Successful Retry drops focus to body                                                     | medium  | retry button unmounts with the hint/error; no keeper covers it                                                                                                                                                     | patch  |
| ECH2           | All-unknown payload shows "Profile is complete"                                          | low     | `filterKnownGaps` → `[]` → complete state; contradicts honest-absence                                                                                                                                              | patch  |
| ECH3           | Window blur clears `lastFocused`                                                         | low     | blur on app switch has `relatedTarget` null → forgotten; background resolution then unrescued                                                                                                                      | patch  |
| ECH5           | Trigger captured as body skips fallback                                                  | low     | `document.body.isConnected` is true → `preventDefault` + body focus                                                                                                                                                | patch  |
| BH7            | Docstring/test name contradict role-gap trigger                                          | low     | `onAddRole` remembers the job-title field, not the action                                                                                                                                                          | patch  |
| BH12           | Negative `onFieldSaved` test flushes one microtask                                       | low     | save chain spans more microtasks; regression could pass                                                                                                                                                            | patch  |
| VG1            | Real `NoteEditorDialog` never shown to forward `onCloseAutoFocus`                        | medium  | pre-verified: deleting the prop keeps both D2 tests green                                                                                                                                                          | patch  |
| VG2            | Page D1 wiring (`onCompanyLinked`, `jobTitle`) indistinguishable from old                | medium  | pre-verified: page mock drops `onCloseAutoFocus`; `onRefresh` is the same function                                                                                                                                 | patch  |
| VG3            | Contact switch after ready untested                                                      | medium  | pre-verified: only the in-flight switch is tested                                                                                                                                                                  | patch  |
| VG4            | Header "Add note" testid path untested                                                   | low     | pre-verified: D2 harness renders `notes={[]}` only                                                                                                                                                                 | patch  |
| BH1            | Focus lands on Add note, then reload unmounts it                                         | false   | `submitCreateNote` calls `onOpenChange(false)` then `onNoteAdded` in one tick (`AddNoteDialog.tsx:133-137`); `handleNoteAdded` starts the reload synchronously, so close and `isLoadingNotes=true` commit together | reject |
| BH14           | Deferred entry cites a missing spec                                                      | false   | the spec is committed with this change                                                                                                                                                                             | reject |
| BH3            | `armed` leaks if the note dialog never closes through the handler                        | low     | `openNoteDialog` always opens it; page unmount drops the refs                                                                                                                                                      | reject |
| BH6            | D1 `click()` without edit-mode check                                                     | low     | inline title is always editable on the contact page                                                                                                                                                                | reject |
| BH8            | `jobTitle` expression duplicated                                                         | low     | covered by the VG2 page test; a selector adds surface                                                                                                                                                              | reject |
| BH9            | `GAP_RELEVANT_FIELDS` rationale inconsistent                                             | low     | redundant refetch is coalesced by single-flight; no harm                                                                                                                                                           | reject |
| BH13           | Page mock renders extra button in all tests                                              | low     | suite green; no count-based query affected                                                                                                                                                                         | reject |
| BH15/ECH6      | Stale `dialogTrigger` / `pendingTarget`                                                  | low     | needs a dialog that opens without closing through the handler; fallback still lands on a valid control                                                                                                             | reject |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean
- `SKIP_REBUILD=true npx vitest run tests/unit/components/ContactIntelligence tests/unit/components/ContactDetail tests/unit/components/ContactModal tests/unit/pages/ContactDetail.test.tsx tests/unit/renderer/components/ContactDetail tests/unit/architecture/locale-parity.test.ts` -- expected: pass
- `npm run check:components && npm run check:circular` -- expected: no new violation
