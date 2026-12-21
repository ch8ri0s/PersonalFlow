---
title: 'Story 89.3 — The Suggestions view no longer scans a mailbox'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '4110cdc27a3740514872a54b594af671e63753ed'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-89-only-supported-sources.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-89-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-89-2-no-screen-offers-a-hidden-source.md'
final_revision: 'd50afd00edbd01f65ab3b59dc76b231c483fb062'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Suggestions view still starts a Gmail scan by itself (empty inbox on open, and every Refresh, including the error banner's Try again), offers a consent row for that scan (`ScanConsentBanner` → `GmailScanConsentCta`), and shows a "Scan for tags" button that calls `kg:workflow:runEmailTagExtraction`, a channel 89.1 no longer registers while Gmail and calendar are hidden. Its empty pending tab does not say where proposals now come from (FR-L29, UX-DR56; the last open item of the 89.1 follow-up in `deferred-work.md`).

**Approach:** The view reads `useHiddenSources()` (89.2). The Gmail scan trigger is disabled while Gmail is hidden (Refresh still re-queries the list); the consent banner renders only while Gmail is visible; the tag-scan button renders only while the tag workflow's sources are not all hidden, using one shared source list with main. The pending tab (All sources) gets a new empty state saying proposals from a connected assistant appear here.

## Boundaries & Constraints

**Always:** one list (AD-31) — the tag workflow's sources (`gmail`, `calendar`) move to `src/shared/hiddenSources.ts` and main's registration gate imports them; hooks are never called conditionally (`useTagScan` and the scan hook still run, they just do nothing / are not reachable); each gate tested with the list active and inactive (`setHiddenSourcesForTests([])` keeps today's behaviour); i18n en+fr, no new string names a hidden source; the empty state keeps its muted icon (`text-muted-foreground`); stable keys.

**Never:** delete the hidden code (scan hook, `useTagScan`, `ScanConsentBanner`, `GmailScanConsentCta`); filter, rewrite or relabel stored suggestions or their provenance line (Epic 77) — including old `gmail_scan` ones (decision: data is kept; logged as DW-1020); change deferred / approved / dismissed or From-assistants empty states; touch assistant text (89.4), last-contacted (89.5), or the activity center (89.2).

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                        | Expected Output / Behavior                                                           | Error Handling |
| ------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------ | -------------- |
| Open empty view                 | list active, 0 pending               | list fetched; no `gmail:refresh`, no scan-progress poll                              | N/A            |
| Refresh / Try again             | list active                          | suggestions re-queried; no Gmail scan                                                | N/A            |
| Toolbar                         | list active                          | no "Scan for tags" button; no tag-extraction call possible                           | N/A            |
| Toolbar, one tag source visible | only `gmail` hidden                  | "Scan for tags" shown (workflow still registered)                                    | N/A            |
| Consent banner                  | list active                          | never rendered, no Manage consent row                                                | N/A            |
| Pending tab, All sources, empty | list active                          | muted icon, title, sentence about a connected assistant; no source offer             | N/A            |
| Other tabs / From assistants    | empty                                | today's empty states                                                                 | N/A            |
| Listed proposals                | `agent:<host>` and other suggestions | listed with today's provenance line                                                  | N/A            |
| List inactive (tests)           | `[]`                                 | today's behaviour: auto/refresh scan, tag button, consent banner, today's empty copy | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` -- `useGmailScanTrigger(refreshSuggestions)`: add an `enabled` flag; `triggerGmailScan` returns at once when off. Callers: auto-trigger effect on empty inbox, `refresh` (also the ErrorBanner retry). File ~400 counted lines (max 500), `useSuggestionsInbox` function must stay under 150.
- `src/renderer/src/components/suggestions/SuggestionsInbox.tsx` -- `FilterBar` "Scan for tags" button (`onScan`, `isScanning`) → optional; `ScanConsentBanner` mount; `EmptyState` pending copy. `useTagScan(inbox.refresh)` stays unconditional.
- `src/renderer/src/components/suggestions/useTagScan.ts`, `ScanConsentBanner.tsx` -- unchanged (kept, unreachable).
- `src/renderer/src/hooks/app/useHiddenSources.ts` -- `useHiddenSources()` → `{ isHidden, areAllHidden }`; tests: `setHiddenSourcesForTests` / `resetHiddenSourcesForTests`.
- `src/electron/handlers/registerHandlerGroups.ts:46` -- private `EMAIL_TAG_WORKFLOW_SOURCES = ['gmail','calendar']`; move to `src/shared/hiddenSources.ts` and import it.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `suggestions.emptyPendingTitle/Description` (today's, kept for list inactive); add assistant variants.
- `tests/unit/components/suggestions/SuggestionsInbox.test.tsx` -- pins scan, banner, tag button and empty copy; mocks `gmailClient`/`gmailScanClient` (hoisted). Run it with the list inactive; add a list-active file.
- `tests/e2e/settings/gmail-scan-suggestions.spec.ts` -- positive Gmail scan e2e; skip on `isHiddenSource('gmail')` like 89.2's e2e.
- `_bmad-output/implementation-artifacts/deferred-work.md` ~4317 -- 89.1 follow-up `resolution:`; close the Suggestions tag scan.

## Tasks & Acceptance

**Execution:**

- [x] `src/shared/hiddenSources.ts` + `registerHandlerGroups.ts` -- export `EMAIL_TAG_WORKFLOW_SOURCES`; main imports it.
- [x] `useSuggestionsInbox.ts` -- `enabled = !isHidden('gmail')` into the scan trigger; refresh still re-queries.
- [x] `SuggestionsInbox.tsx` -- tag button only while `!areAllHidden(EMAIL_TAG_WORKFLOW_SOURCES)`; banner only while Gmail visible; pending + All sources empty state uses the assistant copy while Gmail is hidden.
- [x] `en.json`, `fr.json` -- `suggestions.emptyPendingAssistantTitle`, `suggestions.emptyPendingAssistantDescription`.
- [x] Tests -- existing suite with list inactive; new list-active suite covering every matrix row; e2e skip.
- [x] `deferred-work.md` -- close the tag-scan item; add DW-1020 (old hidden-source suggestions stay listed).

**Acceptance Criteria:**

- Given an empty Suggestions view, when it opens or the user refreshes, then no Gmail or data-source scan starts.
- Given the pending tab with no proposals, when it renders, then it shows a muted icon, a title and a sentence saying proposals from a connected assistant appear here, offers no source to connect, and the other tabs keep today's empty states.
- Given assistant proposals and suggestions not tied to a hidden source, when the view lists them, then they still appear with provenance unchanged.

## Implementation Notes

- `EMAIL_TAG_WORKFLOW_SOURCES` lives in `src/shared/hiddenSources.ts`; `registerHandlerGroups.ts` imports it (the test helper `mockHiddenSources` spreads the real module, so the constant passes through).
- `useSuggestionsInbox` reads `useHiddenSources()` and passes `enabled = !isHidden('gmail')` to `useGmailScanTrigger`; `triggerGmailScan` returns at once when off, so the auto-trigger, Refresh and Try again re-query the list only.
- `SuggestionsInbox`: `FilterBar.onScan` is optional and omitted while `areAllHidden(EMAIL_TAG_WORKFLOW_SOURCES)`; `ScanConsentBanner` mounts only while Gmail is visible; `EmptyState` takes `assistantPending` (Gmail hidden) and swaps only the pending keys, after the From-assistants branch, so other tabs and From assistants keep today's copy. `useTagScan` stays unconditional.
- New keys `suggestions.emptyPendingAssistantTitle` / `emptyPendingAssistantDescription` (en, fr), also wired into `tests/setup/i18n-setup.ts` with `scanForTags` / `scanningForTags` from the real catalog.
- Tests: `SuggestionsInbox.test.tsx` runs with `setHiddenSourcesForTests([])`; new `SuggestionsInbox.hiddenSources.test.tsx` covers every matrix row plus the list-inactive flip. Mutation check: removing the `enabled` guard fails 4 of its tests. The Gmail scan e2e registers only while Gmail is visible (conditional `if`, like 89.2's calendar spec); `tests/e2e/workflows/suggestions-inbox.spec.ts` expects the assistant empty title while Gmail is hidden. E2E not run locally (typecheck:e2e clean for both files).

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-09; blind hunter, edge-case hunter, verification gap — the last found no gaps).

| #   | Finding                                                                                                    | Verdict | Route  | Evidence                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Gmail scan e2e: the unreachable-panel `test.fixme` pin moved behind the Gmail guard                        | low     | patch  | The pin is true whether or not Gmail is hidden; it is registered unconditionally again.                                              |
| 2   | New empty copy names only assistants while vCard import / extraction still create suggestions              | false   | reject | The copy is the frozen AC (UX-DR56) word for word; it does not claim assistants are the only source.                                 |
| 3   | Assistant empty state also shows when a type/confidence filter hides existing pending items                | low     | reject | Pre-existing: today's copy ("No pending suggestions") makes the same claim under a filter; fixing needs a new count branch.          |
| 4   | Spec file not in the diff                                                                                  | false   | reject | Untracked at review time by design (kept out of the reviewed diff); it is committed with the change.                                 |
| 5   | Main tag handler still reaches the Gmail plugin when only Gmail is hidden                                  | low     | reject | Not a shipping configuration (both hidden); 89.1 never starts a hidden plugin, so `getPlugin('gmail')` finds nothing to read.        |
| 6   | No e2e checks the shipping (hidden) toolbar                                                                | low     | patch  | `suggestions-inbox.spec.ts` runs with the real list; it now also asserts no "Scan for tags" button. The full walk is Story 89.6.     |
| 7   | Gmail gate computed in both the hook and the component                                                     | low     | reject | Both read the one `useHiddenSources` store; no second list exists, so they cannot diverge.                                           |
| 8   | `enabled` one-way: auto-scan ref set while disabled; no cleanup if the list changes mid-session (2 layers) | low     | reject | Seed and IPC answer are the same build-time constant, so the list never changes in a real build (same reasoning as 89.2 triage #12). |
| 9   | Test hardcodes the hidden list                                                                             | low     | patch  | Now `[...HIDDEN_SOURCES]`.                                                                                                           |
| 10  | Stale line references in the re-indented e2e comments                                                      | low     | patch  | Corrected.                                                                                                                           |
| 11  | Wrapping the e2e describe in `if` re-indents ~600 lines                                                    | low     | reject | Same pattern 89.2 used (Sonar S1607 forbids `test.skip()`); whitespace-only churn.                                                   |
| 12  | Tracker says in-progress while the ledger says closed                                                      | false   | reject | The PR sets the sprint row and spec to `done`; both land together on merge.                                                          |
| 13  | Renderer gate uses the IPC list, main the build constant; divergence would offer an unregistered channel   | false   | reject | The handler returns `[...HIDDEN_SOURCES]`; both sides read the same constant (89.2 contract).                                        |

## Design Notes

The empty-state copy is gated on Gmail hidden (not unconditional) so an un-hide restores today's copy, matching 89.2's both-branches pattern. The tag button follows main's registration rule exactly (`areAllHidden(['gmail','calendar'])`), so the renderer never offers a channel main did not register.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/components/suggestions tests/unit/handlers tests/unit/shared` -- pass
