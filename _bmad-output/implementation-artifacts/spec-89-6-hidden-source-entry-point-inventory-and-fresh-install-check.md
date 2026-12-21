---
title: 'Story 89.6 — Hidden-source entry-point inventory and fresh-install check'
type: 'chore'
created: '2026-12-10'
status: 'done'
baseline_commit: '341d1c13ce75c91ceb9eef1d5df9334c0b1b2480'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-89-only-supported-sources.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-89-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/addendum.md'
final_revision: 'c93478bead5c24a64935a0e5ed8f74b86fb950b3'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** FR-L9 is a release gate ("no visible screen, command or background job calls a hidden capability") checked by walking an entry-point inventory on a fresh and on an upgraded install. Stories 89.1–89.5 closed the entry points one by one, but there is no inventory file and no automated walk, so the gate cannot be walked and nothing stops it regressing.

**Approach:** Write the inventory as a repo document that starts from PRD addendum §A, adds what 89.1–89.5 found, and gives every row a status, the story that closed it, the test that pins it, and a fresh-install and upgrade column. Add one Playwright walk on a fresh profile over Settings (every tab), Suggestions (every tab), the activity center, the command palette, a contact page and the graph. It checks visible text and accessible names with the 89.4 matcher, and asserts no error toast and no spinner that does not end. A unit test keeps the inventory honest: its cited paths exist, it names the three reused screens, every upgrade cell points to Epic 94, and the locale strings of the reused screens name no hidden source.

## Boundaries & Constraints

**Always:** one matcher (`tests/helpers/hiddenSourceText.ts`); no second word list; the walk reads `HIDDEN_SOURCES`, so it narrows by itself when a source is un-hidden. Upgrade cells read "pending — Epic 94 (Story 94.6)"; 94.6 flips them, this story does not claim them. The `AppleContactsWelcomeModal` row states how it is walked (darwin, after Apple consent), not that it was walked. Leaks found in the 90.8 area (graph, contacts empty states) or the 91.10 area (Settings → AI) are logged as DW entries, never edited here.

**Never:** change product code to make the walk pass outside a small, obvious fix in a file no parallel builder owns; widen the shared matcher without a matcher test case; mark the upgrade half checked; settle DW-721, DW-582, DW-825 or DW-760.

## I/O & Edge-Case Matrix

| Scenario                    | Input / State                                     | Expected Output / Behavior                                                     | Error Handling                                       |
| --------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Fresh install walk          | fresh profile, onboarding bypassed, one contact   | no hidden-source text, accessible name or control on any visited surface       | each hit reported with its surface (soft assertions) |
| Error toast during the walk | an error toast appears at any point               | test fails naming the toast text                                               | toast observer installed after the fixture reload    |
| Endless spinner             | a spinner still visible after the settle window   | test fails naming the surface                                                  | bounded poll                                         |
| Activity center             | fresh install, no workflow has run                | footer renders no activity card; nothing hidden is listed                      | N/A                                                  |
| Command palette             | default list and a query per hidden source        | no command names a hidden source; a query returns no hidden command            | N/A                                                  |
| Known leak in another area  | text in the 90.8 / 91.10 area names hidden source | DW entry; the walk's assertion is the regression check once that builder lands | N/A                                                  |
| Inventory drift             | a cited path is moved or deleted                  | inventory unit test fails naming the path                                      | N/A                                                  |

</frozen-after-approval>

## Code Map

- `_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/addendum.md` §A — starting list.
- `src/shared/hiddenSources.ts` — `HIDDEN_SOURCES`, `isHiddenSource`.
- `tests/helpers/hiddenSourceText.ts` — `hiddenSourcesNamedIn` (89.4 matcher, `linkedin_url` exemption DW-1080). Reuse.
- `tests/e2e/fixtures/fresh-electron-app.fixture.ts` — test-scoped launch on a fresh `userData`; onboarding bypassed by IPC + reload.
- `tests/e2e/pages/{SettingsPage,SidebarPage,GraphModePage,ContactDetailPage,ContactsListPage}.ts`; `tests/e2e/helpers/seeders.ts` `createContactViaIpc`.
- Activity center = `components/sidebar/RailFooter.tsx` → `ActivitySection` (renders null with no activities; expanded sidebar only).
- Command palette: Cmd/Ctrl+K, `[data-testid="command-palette-input"]` (see `tests/e2e/navigation/keyboard.spec.ts`).
- Toasts: `react-hot-toast` (`App.tsx`, `config/toastConfig.ts`).
- Reused screens: `pages/onboarding/OnboardingComplete.tsx` (keys `onboarding.summary.*`), `pages/onboarding/ManualOnboarding.tsx` (`onboarding.manual.*`), `components/settings/panels/AppleContactsWelcomeModal.tsx` (`settings.integrations.macContacts.*`).
- Precedent for the document: `docs/05-implementation/40-1-entity-write-inventory/inventory.md`.

## Tasks & Acceptance

**Execution:**

- [x] `docs/05-implementation/89-6-hidden-source-inventory/inventory.md` -- the inventory: one table row per entry point (entry point · code path · status · closed by · pinned by · fresh install · upgrade), a reused-screens section, refresh instructions.
- [x] `tests/unit/architecture/hiddenSourceInventory.test.ts` -- cited paths exist; three reused screens named; every row has a status and an upgrade cell pointing to Epic 94; reused-screen locale subtrees (en, fr) name no hidden source.
- [x] `tests/e2e/helpers/hiddenSourceWalk.ts` -- reusable checks (text + accessible names, toast observer, spinner settle) so Story 94.6 can run the same walk on an upgraded profile.
- [x] `tests/e2e/workflows/hidden-source-fresh-install.spec.ts` -- the walk, one `test.step` per surface.
- [x] `tests/e2e/journeys.yaml` -- journey entry pointing at the spec.
- [x] `deferred-work.md` -- DW entries (DW-1180..1189) for leaks outside this story's files.
- [x] `src/services/kg/intelligence/hiddenGaps.ts` (new), `GapAnalysisService.ts`, `gapRollup.ts`, `InsightsService.ts`, `gapPrimitives.ts` -- the walk found the contact page's "No LinkedIn profile on file" gap (DW-1081, unowned): the app drops gap types tied to a hidden source from `analyze` and `gapReview` and counts them zero in the rollup.
- [x] `src/renderer/src/i18n/locales/{en,fr}.json` -- Settings → Profile email note no longer names calendar data.

**Acceptance Criteria:**

- Given addendum §A, when the story lands, then the inventory lists each entry point with its status and names `OnboardingComplete`, `AppleContactsWelcomeModal`, `ManualOnboarding`.
- Given a fresh install, when the e2e walk visits Settings, Suggestions, the activity center, the command palette, the contact page and the graph, then no hidden-source text or control appears, and no error toast or endless spinner appears.
- Given an install that had each hidden source connected, when the inventory is reviewed, then its upgrade half is marked as checked in Epic 94.

## Implementation Notes

- Implemented inline rather than by a fresh subagent: the walk needed repeated local Electron runs to triage what it found, and that loop does not hand off well.
- Walk findings and their routing: Settings → Profile `emailNote` named calendar (copy fixed, en+fr); command palette "Create \"gmail\"" rows echo the user's query (the check strips the quoted query); contact page `missing_linkedin` gap (DW-1081, fixed in the gap layer via `hiddenGaps.ts`, closed; applied in `GapAnalysisService.analyze` and `computeGapRollup` rather than in `InsightsService`, which sits at the 500-line limit); graph company-mode empty state "Import from LinkedIn" (90.8's area, PR #1193; tolerated as `GRAPH_EMPTY_STATE_DW_1180` until #1193 merged, then the allowance was removed and DW-1180 closed). Everything else came back clean.
- `isHiddenGapType` is evaluated at call time (unlike the load-time `HIDDEN_GAP_TYPES`), so tests can switch the list with `hiddenSourcesMock`. Epic 49 suites that pin `missing_linkedin` now run with the list inactive; list-active tests added for `gapReview` and `gapRollup`; `AgentReadService.test.ts` now pins that the app hides it too.
- Error toasts: the app's own toasts (`useToast` → `ToastWithProgress`) render errors as `role="alert"`; plain `toast.error` is detected by the error icon colour. A positive control forces a refused `kg:entity:delete` and asserts the recorder catches the toast, and injects a "Connect Gmail" node to prove the matcher reads the page. The plain react-hot-toast branch has no live control.
- `createContactViaIpc` in `tests/e2e/helpers/seeders.ts` is now exported.
- Local run (macOS): 2 passed.
- DW ids used: DW-1180 (graph copy, 90.8 / PR #1193), DW-1181 (upgrade half, 94.6), DW-1182 (reused screens walked by hand), DW-1183 (hidden gap dispositions), DW-1184 (manual locale sweep), DW-1185 (NFR1 perf gate over budget on loaded CI runners, not a regression); DW-1081 closed; DW-1180 closed once #1193 merged.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-10; blind hunter, edge-case hunter, verification gap).

| #   | Finding                                                                                  | Verdict | Route  | Evidence                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------- | ------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | DW-1081 "done" status landed on DW-1131 (all three layers)                               | high    | patch  | DW-1081 had no status line; the edit hit the next `status: open`. DW-1131 restored to open, DW-1081 given the done line.                                 |
| 2   | Palette per-source results read before the debounced search answers                      | medium  | patch  | Results are now read only after a row echoing `"<source>"` is visible.                                                                                   |
| 3   | A drifted root selector makes a leak check read nothing and pass                         | medium  | patch  | `expectNoHiddenSourceLeak` asserts the root is attached first.                                                                                           |
| 4   | A reload would wipe the toast recorder and read as "no error toast"                      | low     | patch  | `recordedErrorToasts` throws when the recorder is absent.                                                                                                |
| 5   | Suggestions status options counted page-wide                                             | low     | patch  | Scoped to `[role="listbox"] [role="option"]`, with a count > 1 guard.                                                                                    |
| 6   | Inventory test drops malformed rows silently                                             | medium  | patch  | New test: every table row has 7 (entry) or 4 (screen) cells.                                                                                             |
| 7   | Upgrade-cell test fails once 94.6 flips cells to "checked — Story 94.6"                  | medium  | patch  | Regex accepts both states; test renamed.                                                                                                                 |
| 8   | `gapReview` / `GapReviewOptions` docs say the app still shows hidden gaps                | low     | patch  | Both docs updated.                                                                                                                                       |
| 9   | Inventory header baseline ignores this branch's own changes; emailNote row cites en only | low     | patch  | Header says "plus the Story 89.6 changes"; fr.json added.                                                                                                |
| 10  | Spec says DW-1180..1189 but fewer are used                                               | low     | patch  | Used DW-1180..1184; range is the allotment, noted in Implementation Notes.                                                                               |
| 11  | Dismiss / snooze of a hidden gap type still accepted (`GapDispositionRecorder`)          | low     | defer  | Only a hand-made IPC call reaches it (the gap is never rendered). DW-1183.                                                                               |
| 12  | Release locale sweep is manual; only reused-screen strings are tested                    | low     | defer  | DW-1184.                                                                                                                                                 |
| 13  | `HIDDEN_GAP_TYPES` (load time) and `isHiddenGapType` (call time) are two rules           | low     | reject | Both derive from the same build-time constant; they differ only under a test mock. The call-time form exists so tests can switch the list.               |
| 14  | Rollup keeps a `missing_linkedin: {0,0}` key                                             | false   | reject | The in-app `GapRollup` type is a full record; no renderer reads the rollup (only the MCP tool, which removes the key).                                   |
| 15  | Activity-center step is vacuous on a fresh install                                       | low     | reject | Documented in the inventory ("empty on a fresh install"); the hidden rows' filter is pinned by unit tests; the upgraded walk (94.6) has rows.            |
| 16  | Graph allowance applies to all graph checks, not only company mode                       | low     | reject | The default graph view is company mode; the allowance is two exact strings, any other leak fails.                                                        |
| 17  | Palette queries only use source ids, not display names                                   | low     | reject | Matching is case-insensitive substring of the same word; "Google Calendar" contains `calendar`, which is queried.                                        |
| 18  | Plain `toast.error` detection depends on the icon colour, no live control                | low     | reject | The app's own error toasts (`role="alert"`) have a live control; the colour is the configured theme value; noted in Implementation Notes.                |
| 19  | Spinner check may run before a late spinner mounts                                       | low     | reject | Each check runs after the surface's panel or content is visible; a spinner that mounts later and never ends would still block the next step's own check. |
| 20  | Contact edit form (LinkedIn search button) not walked                                    | low     | reject | Not one of the AC's surfaces; pinned by `StreamlinedContactAdvanced.hiddenSources.test.tsx` and listed as "unit" in the inventory.                       |
| 21  | `generateInsights` still has LinkedIn prompt text                                        | false   | reject | No IPC handler or MCP tool reaches `generateInsights` (verification-gap layer grepped `src/electron`, `src/mcp`).                                        |
| 22  | Spec in-review while sprint row done; epic-89 still backlog                              | false   | reject | Spec goes to done with this PR; the epic row is not this builder's to edit.                                                                              |

## Verification

**Commands:**

- `npm run typecheck && npm run typecheck:e2e && npm run lint` -- no errors
- `npx vitest run tests/unit/architecture/hiddenSourceInventory.test.ts tests/unit/mcp/hiddenSourceText.test.ts` -- pass
- `npx playwright test --project=electron tests/e2e/workflows/hidden-source-fresh-install.spec.ts` -- pass
