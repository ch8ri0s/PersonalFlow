---
title: 'Story 90.2: Windows export steps on the import page'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: 'cb02b92e48274fa23e5238bfff7d962ce26e1fa5'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '3dc9a754fdd58bf8f3e79ba20b05147ef1858d16'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Windows has no contact sync (FR-L5), so a Windows user on `/import-contacts` must first export a file from the app that holds their contacts, and nothing tells them how. The step-1 / empty-choices pointer ("export your contacts as a CSV or vCard file first") leads to a page with no steps.

**Approach:** Build a reusable `ExportHints` block (`components/BulkImport/ExportHints.tsx`) with per-source export steps for Outlook, Outlook.com, Google and iCloud, strings under the new top-level `import.exportHints.*` namespace in `en` and `fr`. `/import-contacts` shows it at the top, expanded off macOS and behind a collapsed "Exporting from another app" disclosure on macOS, only while no file has been chosen. Pin the UX-DR69 exception (these strings may name Outlook, as a place to export from, and nothing else hidden) in a unit test with the shared hidden-source matcher.

**Decisions (taken by the builder, recorded here):**

- Platform rule is `!isMac()` → expanded, the same rule 90.8's `NoContactsChoices` uses for the export note; Linux therefore behaves like Windows.
- The caller decides the mode (`collapsible` prop); the component does not read the platform, so Story 93.5's dialog applies the same rule.
- The hints show above the progress steps only while `currentStep === 'upload'` and no vCard files are chosen ("before the file is chosen", EXPERIENCE › import-dialog).
- The shared matcher `tests/helpers/hiddenSourceText.ts` gets no exemption: the exception is scoped to the `import.exportHints.*` keys in the new test.

</frozen-after-approval>

## Implementation Notes

- `src/renderer/src/components/BulkImport/ExportHints.tsx` (new): the reusable block. `collapsible` (caller picks by platform), `headingLevel` (2 on the page, 3 in a titled dialog). Collapsed mode is a disclosure button inside the heading (`aria-expanded`; `aria-controls` only while the panel is mounted); the panel is not rendered while collapsed. Sources and step keys live in `EXPORT_HINT_SOURCES`; Outlook carries a fourth line for the new Outlook's menu.
- `src/renderer/src/i18n/locales/{en,fr}.json`: new top-level `import.exportHints.*` (title, toggle, intro, four sources). French avoids "Connectez-vous" ("identifiez-vous") so no hint string contains "connect"/"sync".
- `src/renderer/src/pages/ImportContacts.tsx`: renders `<ExportHints collapsible={isMac()} />` first, only on the upload step, inside the wrapper already hidden while vCard files are chosen. Adding it pushed the page over its `complexity` (15) and `max-lines` (400) caps, so the step indicator moved out unchanged to `components/BulkImport/components/ImportStepsProgress.tsx` (with the `ImportStep` type).
- UX-DR69 exception: `tests/unit/components/BulkImport/ExportHints.strings.test.ts` runs the shared matcher over every `import.*` string (en, fr): only `outlook`, only in the Outlook / Outlook.com blocks; no hint string says connect/sync; en and fr keys match. The shared matcher gets no exemption. 89.6's walk does not visit `/import-contacts`, so nothing flags today; the inventory row is DW-1040.
- Tests: `ExportHints.test.tsx` (both modes, keyboard, heading levels), `ImportContacts.test.tsx` (platform mock; order before the progress steps and chooser; hidden for vCard files, back on exit and after mapping → back; macOS collapsed). `tests/setup/i18n-setup.ts` loads the real `import` catalog.
- Verified: `npm run typecheck`, `npm run lint`, `npm run check:components`, the BulkImport and ImportContacts suites. Not verified: a live look on Windows (no Windows machine); the platform branch is unit-tested through the `isMac` mock.

## Review Triage Log

- Spec unfinished / status in-progress — false: reviewed before finalization; this section and `status: done` close it.
- `aria-controls` names an unmounted panel while collapsed — low, patched: set only when open; test asserts its absence while collapsed.
- Strings-test comment claims a walk excludes the hints root — low, patched: reworded to "a walk that ever visits must exclude it (DW-1040)".
- Outlook/Google CSV headers may not auto-map — maybe-false (medium if true), deferred DW-1041: needs a fixture test against `ColumnMappingService`.
- macOS expanded panel never shows the title; card around a lone link — low, rejected: the AC asks for a collapsed "Exporting from another app" link that reveals the steps; that is what renders.
- `ImportStepsProgress` `complete` → index -1, no aria-current, no own test — rejected: moved unchanged; `setCurrentStep('complete')` is never called; covered through the page tests.
- en/fr key parity not checked — low, patched: parity test added. French connect wording — rejected: `/connect|sync/` already catches "connecter"/"synchroniser".
- Hints not checked after the CSV wizard returns to upload — low, patched: asserted in "navigates back from mapping to upload".
- Step-1 / empty-choices notes don't point to the steps — rejected: those notes are 90.8 / step-1 copy, out of this story's scope; they already say to export first, and the import row leads to the page that now has the steps.
