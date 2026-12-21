---
title: 'Story 90.8: The graph and contacts list with nothing set up'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '8d610f566f37d7ab219b9b6ab6771bbdc7ea115d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'cb02b92e48274fa23e5238bfff7d962ce26e1fa5'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** With only imported contacts, `/network` hides every contact that has no `works_at` edge (Story 61.5's Company-mode declutter), and when no company exists it shows a "No companies" card whose button goes to `/onboarding/linkedin`, a hidden source. With no contacts at all, `/network` and `/contacts` are dead ends ("No network data to display", "No results found.").

**Approach:** Draw every contact in Company mode and decide the graph's empty state from contacts as well as hubs. Build `empty-choices` as a reusable compact `ChoiceList` in `components/setup/` and show it on both pages only when no contact exists, offering step 1's ways in (`visibleWaysIn`) with in-app actions. Gate the mode card's link through the hidden-source list, and translate the table's "no results" defaults.

## Boundaries & Constraints

**Always:**

- `EmptyChoices` is data-only (heading, optional description, choices `{id, title, detail, icon?, state?, status?, note?, onActivate}`), renders `ChoiceRow variant="compact"` inside a `ChoiceList` labelled by its own heading, centred, `max-w-setup-pane-width` (480px). No routes, platform or i18n logic inside, so Epic 93 can feed it.
- Rows come from `visibleWaysIn({ mac: isMac() })`: same order as step 1, Apple row absent (not disabled) off macOS, hidden sources filtered by `isHiddenSource`. Strings under `emptyChoices.*` (en + fr), with the same wording as `onboarding.contacts.*`.
- Actions: Import a file → `/import-contacts`; Create a contact → the page's add modal on `/contacts`, the global add modal (`setShowGlobalAddModal(true)`) on `/network`; Apple Contacts → `/settings` (the step-1 interim, DW-760), logged as DW-1160.
- `/contacts` shows `empty-choices` only when loading is done, there is no error, no search, no company/stale/typed-records filter, and zero contacts. Any search or filter with no match keeps the table's own message. The header stays.
- The graph's `'generic'` decision means "no contact seed" (`contactSeedCount === 0`, mode-independent); it renders `empty-choices` on `/network`.

**Decisions (made without the owner, recorded):**

- Company mode never prunes contacts (reverses Story 61.5's "≥1 `works_at`" rule, required by FR-L16). Tag mode stays a lens: untagged contacts stay hidden there.
- `decideGraphEmptyState` returns `'canvas'` when any hub or contact survives.
- `GraphModeEmptyState`'s mode card links only when its source is not hidden (`useHiddenSources`); the LinkedIn route stays in code, unreachable. Copy no longer names LinkedIn.

**Never:**

- No in-row Apple consent/sync flow (Story 93.4), no Settings deep link (Story 91.10 owns Settings), no edits to step 1's `WaysInList`/`useWayInActions` behaviour, no new IPC channel, no assistant tool/skill text (Story 89.4).

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                       | Expected Output / Behavior                           |
| ----------------- | --------------------------------------------------- | ---------------------------------------------------- |
| Isolated contacts | Company mode, contacts with no relation, no company | Canvas, every contact visible                        |
| No contacts       | `/network` or `/contacts`, empty DB                 | `empty-choices`, 3 rows on macOS, 2 elsewhere        |
| Search miss       | `/contacts`, contacts exist, query with 0 hits      | Table "no results match" message, no `empty-choices` |
| Filter miss       | `/contacts`, company filter with 0 rows             | Table empty message, no `empty-choices`              |
| Mode card         | Tag mode, contacts exist, no tag                    | Tag card (route `/contacts`), unchanged              |

</frozen-after-approval>

## Code Map

- `src/renderer/src/hooks/domain/useGraphModel.helpers.ts` (`applyDeclutterPolicy` step 2) and `graphDeclutterPolicy.ts` (`DeclutterPolicy`, `decideGraphEmptyState`) -- add a `pruneContacts` policy flag (Company false, Tag true); decide from `contactSurvivorCount` too.
- `src/renderer/src/hooks/domain/useGraphDeclutterDisclosure.ts:222` -- pass `contactSurvivorCount`.
- `src/renderer/src/components/RelationshipGraph/GraphModeEmptyState.tsx`, `KnowledgeGraphView.tsx` -- `noContactsContent` slot for `'generic'`; source-gated CTA. `GraphEmptyState.tsx` is the old generic card (kept as the fallback for a host with no slot; both `NetworkGraphContainer` and `GraphModeCanvas` pass one).
- `src/renderer/src/pages/Network/NetworkGraphContainer.tsx`, `src/renderer/src/pages/contacts/index.tsx` -- the two hosts.
- `src/renderer/src/pages/onboarding/step1/waysIn.ts` -- `visibleWaysIn`, reused read-only. `WaysInList.tsx` has the icon map to mirror (sized for the 36px tile).
- `src/renderer/src/components/setup/{ChoiceRow,index}.ts(x)` -- `variant="compact"` already draws the 36px tile and no shadow.
- `src/renderer/src/ui/VirtualizedDataTable/{index.tsx,components/EmptyState.tsx}` -- hard-coded English defaults to translate.
- `tests/setup/i18n-setup.ts` -- the hand-written `onboarding` mock; add `emptyChoices`.

## Tasks & Acceptance

**Execution:**

- [x] `graphDeclutterPolicy.ts`, `useGraphModel.helpers.ts`, `useGraphDeclutterDisclosure.ts` -- policy flag, contact-aware decision; update `tests/unit/hooks/{graphDeclutterPolicy,useGraphModel.helpers}.test.ts`.
- [x] `components/setup/EmptyChoices.tsx` + barrel -- the reusable component; test role/name/compact/width.
- [x] `pages/contacts/NoContactsChoices.tsx` -- builds the rows from `visibleWaysIn` and `emptyChoices.*`, takes `onCreateContact`; test mac/non-mac rows and actions.
- [x] `pages/contacts/index.tsx`, `pages/Network/NetworkGraphContainer.tsx`, `KnowledgeGraphView.tsx`, `GraphModeEmptyState.tsx` -- wire both pages; source-gated mode CTA; tests.
- [x] `ui/VirtualizedDataTable` -- `t()` defaults.
- [x] `i18n/locales/{en,fr}.json`, `tests/setup/i18n-setup.ts` -- `emptyChoices.*`, reworded `graphMode.emptyState.workRelationships.*`; parity test against `onboarding.contacts.*`.

**Acceptance Criteria:**

- Given imported contacts and no company, when `/network` renders in Company mode, then each contact is drawn and no empty card shows.
- Given LinkedIn on the hidden list, when the Company-mode card renders, then it has no link to `/onboarding/linkedin` and no text naming LinkedIn.
- Given no contacts, when `/contacts` or `/network` opens, then a list labelled by the `emptyChoices` heading shows compact rows (Apple Contacts on macOS only, Import a file, Create a contact), and activating Import a file navigates to `/import-contacts`.

## Implementation Notes

- Story 93.3 shipped step 1 (`WaysInList`, `visibleWaysIn`) before this story, so `NoContactsChoices` reuses `visibleWaysIn` read-only; `EmptyChoices` is the data-only compact list Epic 93 can feed with live row states.
- `isNoContactsState` (`pages/contacts/noContactsState.ts`) holds the `/contacts` rule so it is testable without the page.
- The table defaults moved to `dataTable.*` keys and are applied in `TableLayout.tsx` (applying them in `VirtualizedDataTable/index.tsx` pushed it over the function-length lint limit). English values are unchanged.
- `emptyChoices.description` copy ("Bring your contacts in. They stay on this computer.") is the builder's; the docs give no wording.
- DW-762 (the LinkedIn remedy on the graph card) is closed by this story; DW-1160 records the Apple Contacts interim; DW-1161 the unverified layout at scale.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                                                                      | Verdict     | Route / evidence                                                                                                                                                                         |
| --- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind                   | Company-mode card is now unreachable, but comments describe it as live                                                       | low         | patch: comment says it is effectively unreachable; the code stays (AD-31 pattern, frozen decision)                                                                                       |
| 2   | blind                   | No hint about companies when contacts have no employer                                                                       | false       | FR-L16 and EXPERIENCE say related-or-not contacts are drawn, and "Graph, no relations yet" is "not an empty state"; no hint is specified                                                 |
| 3   | blind, edge             | CTA "Import contacts" still routes to `/onboarding/linkedin` when LinkedIn is not hidden                                     | low         | Rejected: the hidden list is a build-time constant that hides LinkedIn in this release, so the button cannot render; re-pointing it would drop the frozen "route stays in code" decision |
| 4   | blind, edge             | `GraphModeCanvas` passes no slot: zero contacts still dead-ends, and companies with no contacts are replaced by the old card | medium      | patch: `GraphModeCanvas` passes `NoContactsChoices` too                                                                                                                                  |
| 5   | blind                   | "Create as new: \"term\"" is concatenated, wrong punctuation in French                                                       | low         | Rejected: pre-existing; the contacts table passes its own label, and fixing the sentence means a new interpolated key on every caller                                                    |
| 6   | blind                   | `@param isFocusedNetwork` comment still says step 2 hides every contact                                                      | low         | patch: reworded for Tag mode                                                                                                                                                             |
| 7   | blind                   | `hubSeedCount` is passed to `decideGraphEmptyState` but unused                                                               | low         | Rejected: harmless; narrowing the type touches every caller and test for no behaviour change                                                                                             |
| 8   | blind, verification-gap | No test proves the real `KnowledgeGraphView` forwards `noContactsContent` (Network tests mock it)                            | medium      | patch: sigma-suite case with zero Contact seeds                                                                                                                                          |
| 9   | blind, edge             | Ways-in rows use the static hidden list while the mode card uses `useHiddenSources`                                          | false       | AD-31: the list is one build-time constant; the IPC read returns the same constant, and the hook is seeded from it, so the two cannot disagree in a build                                |
| 10  | blind, edge             | `EmptyChoices` renders an empty list if every way is filtered out                                                            | false       | `file-import` and `manual` are not hideable sources, so at least two rows always render                                                                                                  |
| 11  | blind                   | Layout and performance with a large address book of unrelated contacts unverified                                            | maybe-false | defer DW-1161 (medium, unverified): needs a live check with thousands of unrelated contacts                                                                                              |
| 12  | blind                   | Spec status and tracker row disagree; spec evidence sections empty                                                           | false       | The tracker row moves to done with the PR; the spec's sections are filled at this step                                                                                                   |
| 13  | blind                   | Section and list are both named by the heading                                                                               | low         | Rejected: UX-DR21 requires the list to be labelled; the region name is the same heading, read once on entry                                                                              |
| 14  | edge                    | Companies but no contacts: `'generic'` replaces drawn companies                                                              | false       | Frozen decision: `'generic'` means no contact, mode-independent; the host now shows the ways in (row 4)                                                                                  |
| 15  | edge                    | A falsy non-null `noContactsContent` renders an empty wrapper                                                                | false       | No host passes one; both hosts pass an element                                                                                                                                           |
| 16  | verification-gap        | Page-level wiring of stale, typed-records and local-error guards untested                                                    | medium      | patch: three page cases                                                                                                                                                                  |
| 17  | verification-gap        | Translated table defaults asserted only against identical English text                                                       | low         | Rejected: copy-only risk; the repo has no French-render pattern for this table                                                                                                           |

## Verification

**Commands:**

- `npm run typecheck` -- 0 errors
- `npm run lint` -- 0 errors
- `npx vitest run tests/unit/hooks tests/unit/components/setup tests/unit/pages src/renderer/src/components/RelationshipGraph src/renderer/src/pages` -- all pass

**Manual checks:** layout and camera framing with many isolated contacts in Company mode (cannot be asserted in jsdom).
