---
title: 'Story 93.5: Import a file from step 1'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'ecb2dc7c05c64f496d7dfa33be6ed4398f05f5a4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-93-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-93-4-sync-apple-contacts-from-step-1.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '85ddb1a987c4648013348e93d26b16876368b056'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Step 1's "Import a file" row navigates to `/import-contacts` (93.3 interim, DW-760), which mounts the shell mid-onboarding and never returns to step 1 with a row state. The CSV report there also reads fields the wire never sends (`successful`, `failed`) and hardcodes English.

**Approach:** Lift the `/import-contacts` flow (file chooser → CSV wizard or vCard flow → report) into one shared `ContactImportFlow` that both the page and a new `import-dialog` mount. Step 1's import row opens the dialog over the step (UX-DR26), writes its own state into the step-1 session store (`setWayInState`), and returns focus to the row on close (EXPERIENCE › File import dialog, UX-DR37, UX-DR60).

## Boundaries & Constraints

**Always:**

- Dialog: the shadcn `Dialog` (controlled; counts in `modalCount`), width `min(880px, 100vw-48px)`, height ≤ `min(80vh, 100vh-48px)` with the body scrolling (`tabIndex=0` body), `DialogTitle` + `DialogDescription`, its own polite `role="status"` region. Off macOS `ExportHints` (expanded, heading level 3) shows first while choosing; on macOS it is collapsible.
- Never stacked: the row does not open the dialog while another modal is open (`modalCount > 0`).
- While importing: no close button, `Esc`/outside click/`onOpenChange(false)` are refused, a visible line says why, and `Esc` also announces that line in the dialog region (never silent).
- Progress: CSV progress = stored contact count delta (refetched on `kg:change`) over the uploaded row total; the dialog region announces each 25% threshold crossed (25/50/75), at most once each. vCard has no total: one "importing" announcement, indeterminate progress. No new IPC channel.
- Report: CSV counts are derived from the wire (`created`/`updated`/`merged`/`errors` arrays; skipped = `totalProcessed` − the others, floored at 0): added, merged (updated + merged), skipped, and failed rows listed. vCard keeps `VCardImportReportView`. Failed: reason + "Try again", in a `role="alert"`.
- Row (session store, never persisted): importing → In progress; report → Done "n contacts added" (CSV `created`, vCard `added`; zero → "no new contacts"); failed then closed → Failed + "Try again" (reopens the dialog); closed before importing → unchanged. Re-activating Done opens a fresh dialog.
- On close: `onCloseAutoFocus` focuses the row's primary control; one polite frame announcement per finished import ("n contacts added from a file. Continue is available." / none added / failed). Continue comes from the footer's stored count.
- In the dialog the report offers Close, never "View contacts" (it would mount the shell). The page keeps "View contacts" / "Import another file" and every existing test id.
- en + fr for every new or fixed string, `_one`/`_other`.

**Never:** no new IPC channel or backend change; no change to the import engine; no edit to `OnboardingFrame.tsx`, step 2 (`/onboarding/ai`), or MCP code; no change to `NoContactsChoices` (shell; keeps the page); no step-3 tile (93.9); no change to the shared hidden-source matcher.

## I/O & Edge-Case Matrix

| Scenario             | State                                 | Dialog / row                                                                  |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------------- |
| Open                 | idle row, no modal open               | dialog choose state; Windows: export steps first                              |
| Another modal open   | consent dialog open                   | dialog does not open                                                          |
| Wrong type           | `.txt` chosen                         | inline alert tied to "Choose files" (`aria-describedby`), chooser stays       |
| Closed before import | choose/mapping/vCard list → Close/Esc | row unchanged, focus on "Import a file", no announcement                      |
| CSV import           | 400 rows, count grows                 | row In progress; region: 25%, 50%, 75% once each; report added/merged/skipped |
| vCard import         | 2 files                               | region "Importing 2 files"; report via `VCardImportReportView`                |
| Esc during import    | importing                             | dialog stays; region announces why                                            |
| Report → Close       | created 312                           | row Done "312 contacts added"; frame announces with Continue; focus on row    |
| Failed → Close       | execute `success:false`               | in dialog: alert + Try again; after close row Failed + "Try again"            |
| Relaunch mid-import  | fresh renderer, 200 committed         | row idle; footer "Continue with 200 contacts" (DB count)                      |

</frozen-after-approval>

## Code Map

- `src/renderer/src/pages/ImportContacts.tsx` -- holds the CSV wizard state machine inline (upload → mapping → validation → options → execution) plus the vCard branch; lift it into `components/BulkImport/ContactImportFlow.tsx` (+ `hooks/useCsvImportWizard.ts`). The page keeps its header, history toggle and `page-import-contacts-*` test ids.
- `components/BulkImport/ImportExecution.tsx` + `hooks/useImportExecution.ts` -- `bulk-import:execute` returns `{totalProcessed, created[], updated[], merged[], errors[{index,error}], sessionId}`; normalize to counts there. `useImportProgress` polls a session entity this path never updates (DW).
- `components/BulkImport/components/ImportCompleteState.tsx`, `ImportErrorState.tsx` -- hardcoded English, wrong fields; translate, make `onViewContacts` optional, `role="alert"` on the error. Keep `import-execution-*` test ids (e2e `import.spec.ts`).
- `components/BulkImport/VCardImportFlow.tsx` + `hooks/useVCardImport.ts` -- add `onStatusChange`; `onViewContacts` optional.
- `components/BulkImport/ContactFileChooser.tsx` -- add the error id to the button's `aria-describedby`.
- `components/BulkImport/ExportHints.tsx` -- reuse (`collapsible={isMac()}`, `headingLevel={3}`); UX-DR69 exception (DW-1040).
- `ui/shadcn/dialog.tsx` -- `DialogContent` always renders the X; add `showCloseButton` (default true).
- `stores/uiStore` `modalCount` -- the never-stacked guard.
- `pages/onboarding/step1/waysInSession.ts` -- `setWayInState('importFile', …)`; the seam built for this story.
- `pages/onboarding/step1/{WaysInList.tsx,useWayInActions.ts}` -- import row from a new `useImportFileRow`; drop `importFile` from `INTERIM_WAY_IN_ROUTES`.
- `pages/onboarding/step1/useAppleContactsRow.ts` -- the pattern to follow (primaryRef, announce once, Try again focuses primary first).
- `pages/onboarding/frame/onboardingFrameContext.ts` -- `announce(text)` (polite).
- `tests/unit/pages/Welcome.test.tsx`, `tests/unit/pages/ImportContacts.test.tsx`, `tests/unit/components/BulkImport/ImportCompleteState.test.tsx` -- update.

## Tasks & Acceptance

**Execution:**

- [x] `ui/shadcn/dialog.tsx` -- `showCloseButton` prop.
- [x] `components/BulkImport/{ContactImportFlow.tsx,hooks/useCsvImportWizard.ts}` -- shared flow with `onPhaseChange` / `onViewContacts?` / `exportHintsHeadingLevel`; `ImportContacts.tsx` mounts it.
- [x] `ImportExecution`, `useImportExecution`, `ImportCompleteState`, `ImportErrorState`, `VCardImportFlow`, `useVCardImport`, `ContactFileChooser` -- callbacks, wire normalization, i18n, a11y.
- [x] `pages/onboarding/step1/ImportFileDialog.tsx` (+ parts) -- dialog, region, close lock, quartile announcements.
- [x] `pages/onboarding/step1/useImportFileRow.ts` -- row props, open guard, focus return, store writes, outcome announcement.
- [x] `WaysInList.tsx`, `useWayInActions.ts` -- wire it.
- [x] en/fr locales.
- [x] Tests: matrix rows (dialog + row hook), wire normalization, quartile helper, page regression, Welcome update.
- [x] `deferred-work.md` -- close the Import half of DW-760; log DW-1220+.

**Acceptance Criteria:**

- Given the report, when Close is pressed, then focus is on "Import a file", the row reads Done with the count, and the footer shows Continue.
- Given `/import-contacts`, when a CSV and a vCard are imported, then the page behaves as before (same test ids, "View contacts" and "Import another file").

## Implementation Notes

- Non-interactive run: decisions taken without the owner and logged as DW (progress source, failed-row state, CSV skipped derivation, stale `processing` session entity).
- Found and fixed: the CSV report read `successful` / `failed`, which `bulk-import:execute` never sends (it sends `created` / `updated` / `merged` / `errors` arrays), so `/import-contacts` showed "undefined of N". `normalizeCsvImportResult` derives the counts; `ImportCompleteState`, `ImportErrorState`, `ImportResultSummary` and `ErrorTable` are now translated.
- `/import-contacts` and the dialog share `ContactImportFlow` + `useCsvImportWizard`; `ImportContacts.tsx` keeps its header, history and test ids (eslint suppressions for the page dropped).
- Hidden-source walk (DW-1040): the dialog is closed during the step-1 walk in `onboarding-welcome-screen.spec.ts` and `Welcome.test.tsx`, so `ExportHints` never enters it. A future walk that opens the dialog off macOS must skip `[data-testid="import-export-hints"]`.
- AC4 (relaunch mid-import): committed batches are separate transactions (engine `runBatches`); the row lives only in the session store, so a fresh renderer shows it idle and the footer count comes from the DB. Not exercised end to end (no e2e kills the app mid-import).
- DW ids used: DW-1220..DW-1224. DW-760 amended (Import landed; Create a contact still interim).

## Spec Change Log

## Review Triage Log

| #   | Finding                                                                         | Layer            | Verdict | Action                                                                                                           |
| --- | ------------------------------------------------------------------------------- | ---------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | CSV report / failure view takes no focus when progress unmounts                 | blind            | medium  | patch: focus the state heading on mount (as `VCardImportFlow`)                                                   |
| 2   | Host percent shown with "Starting import..." text; null percent shown as 0%     | blind, edge-case | low     | patch: pass null through, show the percent as text                                                               |
| 3   | Baseline stays null when `storedCount` is null at import start                  | blind, edge-case | low     | patch: take the first non-null count; test                                                                       |
| 4   | Retry before the previous run's `kg:change` refetch inflates the baseline       | edge-case        | low     | reject: refetch lands within a tick; the user must go through mapping/options again before a retry starts        |
| 5   | Headings inside the dialog are h2 like the dialog title                         | blind            | low     | reject: threading one level through every flow view adds props across five components for an outline nuance      |
| 6   | Dialog closable during upload / validation                                      | blind            | false   | the matrix's "closed before import" covers it: no contact is written before execute; the upload session is inert |
| 7   | A failed re-run replaces an earlier Done on the row                             | blind            | low     | reject: the row reports the last run truthfully; contacts and the footer count stay                              |
| 8   | `ErrorTable` key `${rowNumber}:${error}` can repeat                             | blind, edge-case | low     | reject: strictly better than the previous `rowNumber` key; a repeat only costs a dev warning                     |
| 9   | `ContactImportFlow` phase mapping and dialog-mode actions untested              | verification-gap | medium  | patch: real-flow dialog-mode test                                                                                |
| 10  | `ImportExecution` host-percent branch, poll gating, empty-error branch untested | verification-gap | medium  | patch: `ImportExecution.test.tsx`                                                                                |
| 11  | CSV execute failure not logged; non-Error rejection gives an empty reason       | blind, edge-case | low     | patch                                                                                                            |
| 12  | `DialogContent` default `closeLabel` is English                                 | blind            | low     | defer: DW-1224 (pre-existing label, shared primitive)                                                            |
| 13  | Page test ids (`page-import-contacts-*`) render inside the dialog               | blind            | low     | reject: no selector depends on uniqueness across page and dialog; they never coexist                             |
| 14  | Body region has the same name as the dialog                                     | blind            | low     | reject: harmless repetition; a distinct label adds a string for no user gain                                     |
| 15  | "Merged" count includes plain updates                                           | blind            | low     | reject: matches the vCard report's wording (90.1) for the same engine outcome                                    |
| 16  | Ref written during render in the progress hook                                  | blind            | low     | reject: lint (incl. react-hooks) passes; the write is idempotent per phase object                                |
| 17  | `partialDetail` says other rows were imported when none were                    | edge-case        | low     | patch                                                                                                            |
| 18  | Failed phase after unmount leaves the row In progress                           | edge-case        | false   | the dialog cannot unmount mid-import: it is modal and close-locked, and step 1 has no Back                       |
| 19  | Error index fallback blames the wrong row                                       | edge-case        | low     | reject: the engine always sets `index`; covered by DW-1223                                                       |
| 20  | Upload/validation failure logs only the message                                 | edge-case        | low     | reject: the message is the useful part; stacks of IPC errors point at the client                                 |
| 21  | Page summary test ids `-total` / `-successful` / `-success-rate` removed        | edge-case        | false   | no test or e2e references them (grep); they displayed fields the wire never sent                                 |
| 22  | Zero-added import on an empty store shows no Continue                           | edge-case        | false   | by spec: Continue comes from the stored count; zero stored contacts means Skip                                   |

## Verification

**Commands:**

- `npm run typecheck`; `npm run lint`; `npm run check:components` -- no new violations
- `npx vitest run src/renderer/src/pages/onboarding tests/unit/pages tests/unit/components/BulkImport` -- pass
