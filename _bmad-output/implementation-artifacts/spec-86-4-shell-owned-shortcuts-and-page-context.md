---
title: 'Story 86.4 — Shell-owned shortcuts and page context'
type: 'refactor'
created: '2026-10-14'
status: 'done'
baseline_commit: 'c47966213f1889e32516836cd1e44ebe7fd40ea7'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** ⌘K and ⌘⇧A are each handled by a listener inside a feature hook (one per mounted caller), page context for the AI chat panel and the drawer is derived ad hoc from the pathname, the sidebar marks its active item with its own `startsWith` check and no `aria-current`, and focus after a palette navigation is left to chance.

**Approach:** One shell keydown listener (`useShellShortcuts`), one page-context hook (`useShellContext`) feeding the AI panel, the drawer and the nav's `aria-current`, and an explicit focus rule for palette navigation (Story 86.4; AR7 single listener, AR12, AR13; FR6, FR74; NFR-A1, NFR-A4).

## Boundaries & Constraints

**Always:**

- `hooks/ui/useShellShortcuts.ts`: one `window` `keydown` listener, bubble phase. ⌘K / Ctrl+K (no Shift, no Alt) toggles the palette (`toggleCommandPalette`); ⌘⇧A / Ctrl+Shift+A toggles the AI chat panel (`toggleAiAssistant`). Keys match case-insensitively. Both fire from any target, text fields included, call `preventDefault()` when they act, and do nothing for an event already `defaultPrevented`. Mounted by `AppShell` and by `GraphLayout` (until Story 86.7) — never both at once — so exactly one listener exists.
- The listener in `useCommandPalette` is removed (the hook keeps returning the slice state/setters for its callers); `useAiChatShortcut` is deleted with its callers switched to `useShellShortcuts`.
- `hooks/ui/useShellContext.ts` returns `{ currentPage, selectedEntityId, activeNavRoute }`:
  - Graph mode: `currentPage = 'graph'`, `selectedEntityId = graphMode.selectedNodeId ?? null`, `activeNavRoute = null`; nothing pathname-derived.
  - Classic: `currentPage` = today's AI-panel mapping from `utils/routeMetadata` (`contact-detail`, `companies`, else `dashboard`); `selectedEntityId` = the contact id on a contact-detail path, else `null`; `activeNavRoute` = `'/' + first pathname segment` (`/contacts/42` → `/contacts`), `null` on `/`.
- The AI chat panel (Classic `ShellSidePanels` and Graph-mode `GraphLayout`) gets `currentPage` and, when `selectedEntityId` is set, `selectedData = { entity_id: selectedEntityId }` from `useShellContext` — in Graph mode only while the selected node is visibly selected (node detail open) and is a contact, since the panel's enrichment handles contacts only (new; amended 2026-10-14, see Spec Change Log). The drawer keeps its own `selectedEntityId` store field; in Graph mode no pathname-derived entity reaches it.
- Sidebar nav items are active, and carry `aria-current="page"`, iff their path equals `activeNavRoute` (compare an item's first segment if its path has more); the active classes stay as today; no other pathname check decides the active item.
- Palette: when a selection navigates, `DialogContent` `onCloseAutoFocus` calls `preventDefault()` and focuses `#shell-main` if it exists (otherwise Radix's default applies); closing without navigating (Escape, create commands that open a modal) keeps Radix's default return to the trigger / previously focused element. Rail and view-mode-toggle navigation never move focus.

**Never:**

- No ⌘B (Story 87.8); no Escape changes (86.10); no Electron menu accelerators; no text-entry guard on ⌘K / ⌘⇧A.
- Do not change the drawer's entity-type derivation (deferred) or what the AI panel does with its context.

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                                   | Expected Output / Behavior                                                                                                     | Error Handling |
| ------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| ⌘K anywhere         | focus in body, or in an input                                   | palette toggles; `preventDefault` called                                                                                       | N/A            |
| ⌘⇧A in a text field | focus in a textarea                                             | AI panel toggles                                                                                                               | N/A            |
| Already handled     | ⌘K event with `defaultPrevented`                                | nothing toggles                                                                                                                | N/A            |
| Other chords        | ⌘J, ⌘⇧K, K without modifier                                     | nothing                                                                                                                        | N/A            |
| One listener        | `AppShell` mounted                                              | exactly one shell `keydown` listener registered                                                                                | N/A            |
| Contact detail      | Classic `/contacts/42`                                          | `{ currentPage:'contact-detail', selectedEntityId:'42', activeNavRoute:'/contacts' }`; Contacts nav item `aria-current="page"` | N/A            |
| Root                | Classic `/`                                                     | `activeNavRoute: null`; no item current                                                                                        | N/A            |
| Graph mode          | `viewMode='graph'`, node `n7` selected, pathname `/contacts/42` | `{ currentPage:'graph', selectedEntityId:'n7', activeNavRoute:null }`                                                          | N/A            |
| Palette navigates   | select an entity / navigation command                           | focus on `#shell-main`                                                                                                         | N/A            |
| Palette Escape      | open from the trigger, press Escape                             | focus back on the trigger                                                                                                      | N/A            |
| Rail click          | click a nav item                                                | focus stays on that item                                                                                                       | N/A            |

</frozen-after-approval>

## Code Map

All paths under `src/renderer/src/` unless noted.

- `hooks/ui/useAiChatShortcut.ts:18-32` -- `(meta||ctrl) && shift && key A/a` → `preventDefault`, `toggleAiAssistant`; callers `layout/AppShell.tsx:18,42`, `graph-mode/GraphLayout.tsx:17,57`; test `tests/unit/hooks/ui/useAiChatShortcut.test.ts` (move its cases to the new hook's test, delete the file).
- `hooks/ui/useCommandPalette.ts:58-69` -- ⌘K listener (`key==='k'` only) to remove; callers `layout/ShellOverlays.tsx:9,41-44` (comment says "until Story 86.4"), `graph-mode/GraphLayout.tsx:16,54-55`; barrel `hooks/ui/index.ts:61-62`; tests `tests/unit/hooks/ui/useCommandPalette.test.ts:136-222` (keyboard + cleanup blocks move to the new hook's test).
- `layout/ShellSidePanels.tsx:24-28,47,54-57,66-70` -- `getAiChatPage`, `contactDetailId`, drawer `entityType` (keep), AI `currentPage` / `selectedData`; `graph-mode/GraphLayout.tsx:145-151` -- AI panel `currentPage="graph"`, no `selectedData`.
- `utils/routeMetadata.ts:10,27,36` -- `isContactDetailPage`, `getContactDetailId`, `isCompaniesPage` (also `/organizations`).
- `stores/ui/graphSlice.ts:17-19` -- `graphMode.selectedNodeId` (+ label, entity type); `selectGraphMode`, `selectViewMode` in `stores/ui/selectors.ts`.
- `components/AiChatSidebar.tsx:43-62` -- props `currentPage?`, `selectedData?`, `triggerRef?`.
- `components/sidebar/NavComponents.tsx:67,133` -- `isActive = currentPath?.startsWith(item.path)` (Collapsed / Expanded items; classes :69-75, :135-143); `currentPath` flows `layout/ClassicRail.tsx:23` → `sidebar/index.tsx:37,54` → `Expanded.tsx`/`Collapsed.tsx`; nav paths `sidebar/components.tsx:77-130`. `components/sidebar/` must not import `layout/` (`hooks/ui/` is fine).
- `components/CommandPalette/CommandPalette.tsx:298-308` -- `DialogContent` has `onOpenAutoFocus` only; `useCommandPaletteLogic.ts:334-341` (entity → `navigate`), `:346-375` (commands; create-\* open modals), `:377-389` (create-from-search, no navigate) — each calls `onOpenChange(false)` before `navigate`.
- `layout/ShellContent.tsx:32-35,58-60` -- trigger and `#shell-main` (`tabIndex={-1}`).
- Existing tests to keep green: `tests/unit/renderer/components/AppShell.test.tsx:309-346` (page context `data-*`), `tests/unit/components/CommandPalette/CommandPalette.test.tsx`; e2e `navigation/keyboard.spec.ts:44-56`, `keyboard-only-crud.spec.ts:96-119`, `ai-chat/chat-panel-open-extract.spec.ts:138-150` (dispatches ⌘⇧A on `globalThis`), `navigation/sidebar.spec.ts:53-61` (asserts the active class).

## Tasks & Acceptance

**Execution:**

- [x] `hooks/ui/useShellShortcuts.ts` -- the one listener; mount it in `AppShell` and `GraphLayout`; remove the `useCommandPalette` listener; delete `useAiChatShortcut`.
- [x] `hooks/ui/useShellContext.ts` -- page context; wire `ShellSidePanels`, `GraphLayout`'s AI panel, and the sidebar nav (`ClassicRail` → nav items) to it.
- [x] `components/sidebar/NavComponents.tsx` -- active state and `aria-current` from `activeNavRoute`.
- [x] `components/CommandPalette/*` -- `onCloseAutoFocus` rule (track "this close navigated" in the selection handlers).
- [x] Tests -- every I/O matrix row; moved shortcut tests; `useShellContext` table; `aria-current` on Expanded and Collapsed items; palette focus after navigation and after Escape.

**Acceptance Criteria:**

- Given the renderer source, when `grep -rn "addEventListener('keydown'" src/renderer/src/hooks/ui src/renderer/src/layout` runs, then only `useShellShortcuts` registers a shell shortcut listener, and `useAiChatShortcut` no longer exists.
- Given the e2e suite, when it runs, then it passes unchanged.

## Implementation Notes

- Planning (2026-10-14): over the 1,600-token guideline, kept whole (one story, fixed ACs); no open questions. Decisions: `useCommandPalette` keeps its state accessors, loses its listener; `useAiChatShortcut` deleted; Graph mode's AI panel now receives the selected node as `selectedData`; `activeNavRoute` is the first path segment; palette focus moves to `#shell-main` only when it exists (Graph mode keeps Radix's default until 86.7). Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): `matchShellShortcut` is pure (tested directly); `getShellContext` is pure, `getNavRoute` lives in `utils/routeMetadata`, `isNavItemActive` in `sidebar/navShared.ts`; `SidebarProps.currentPath` became a required `activeNavRoute`. Finding: the palette is a modal `Dialog` without a `Dialog.Trigger`, so Radix's default close focus lands on `<body>`, not the trigger — `usePaletteCloseFocus` (used by `useCommandPaletteLogic`) captures the element focused at open (layout effect, before the input autofocuses) and restores it on a non-navigating close only when focus was lost, which satisfies the frozen matrix row without changing it; navigating closes focus `#shell-main` when present. e2e not run by the subagent (shared native ABI).

- Review pass 1 patches (2026-10-14): the palette's `<Command>` `onKeyDown` owns its ⌘K/Ctrl+K close (shares `matchShellShortcut`; stops cmdk's Ctrl+K vim binding; the shell listener then sees `defaultPrevented`); Graph-mode `selectedEntityId` gated on `nodeDetailOpen`; Graph-mode `selectedData` only for `Contact` nodes (`isContact` from the pure `services/kg/entityType`, already imported by the palette and recent-entities list); `event.repeat` ignored; comments/docs repointed; planning AD-115 and Story 87.12 now cite `useShellShortcuts` (`toggleAiAssistant`). Final verification: typecheck, lint, 1,121 tests (91 files), check:components, check:circular exit 0; e2e subset (9 specs) 22/22 on a fresh `electron-vite build`.

## Spec Change Log

- 2026-10-14, review pass 1 (autonomous under Olivier's `/goal`; flagged in the PR): the frozen Graph-mode `selectedData` rule was narrowed. Trigger: blind-hunter showed that an Organization node made the AI panel stage contact-only enrichment (title/email/phone, a `works_at` from an organization) against it, and edge-hunter showed `selectedNodeId` survives a Graph → Classic → Graph round trip with no node visibly selected. Amended: Graph mode passes `selectedData` only while node detail is open and the node is a contact. Known-bad state avoided: chat enrichment silently targeting a stale or non-contact node. KEEP: everything else in the implementation (single listener, pure matchers, `getShellContext`, `activeNavRoute`, `usePaletteCloseFocus`).

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (11), edge-case-hunter (9), verification-gap (1 + 1 other); merged by root cause.

| #   | Layer           | Finding                                                                                                              | Verdict | Evidence                                                                                                                                                                                                                                                                 | Route                                                                                |
| --- | --------------- | -------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 1   | vgap+blind+edge | Ctrl+K inside the open palette no longer closes it (Windows/Linux)                                                   | medium  | cmdk 1.1.1 `vimBindings` (default on) calls `preventDefault` on Ctrl+K in the palette input; the new `defaultPrevented` guard then skips it; the old listener ignored `defaultPrevented`; every "second press closes" test dispatched on `window` against a stub palette | patch (palette owns its ⌘K/Ctrl+K close in `Command` `onKeyDown`; real-palette test) |
| 2   | edge+blind      | AI panel targets a stale graph node                                                                                  | medium  | `switchToClassic` / `closeAllGraphOverlays` clear `nodeDetailOpen` but keep `selectedNodeId`; the hook test drove `setGraphSelectedNode`, which no production code calls                                                                                                 | patch (gate on `nodeDetailOpen`)                                                     |
| 3   | blind           | Graph mode makes a non-contact node the enrichment target                                                            | medium  | `ChatEnrichmentService` parsers and `works_at` proposals are contact-only; `selectedNodeEntityType` ignored                                                                                                                                                              | patch after an autonomous intent amendment (Spec Change Log)                         |
| 4   | edge+blind      | Held chord auto-repeats toggles                                                                                      | low     | no `event.repeat` check; each AI-panel toggle remounts the panel and moves focus; one-line guard                                                                                                                                                                         | patch                                                                                |
| 5   | edge+blind      | Comments/docs name removed listeners; `sidebar.spec` says there is no aria-current                                   | low     | `keyboard.spec.ts:40-42`, `keyboard-only-crud.spec.ts:9,95`, `chat-panel-open-extract.spec.ts:138`, `sidebar.spec.ts:53`, `useCommandPalette.ts:12`, `ai-chat-entry-points.md:33`; planning AD-107/AD-115 and Story 87.12 cite `useAiChatShortcut`                       | patch (planning docs fixed by the orchestrator)                                      |
| 6   | blind           | A navigating close in Graph mode leaves focus on `<body>`                                                            | low     | Graph-mode palette navigation is inert until 86.6/86.7; 86.7 brings `#shell-main` into Graph mode; the frozen rule says Radix's default applies when `#shell-main` is absent                                                                                             | rejected (interim, ends in 86.7)                                                     |
| 7   | blind+edge      | Ctrl accepted on macOS, Alt accepted on ⌘⇧A, no `event.code` fallback for non-Latin layouts                          | low     | all three are the previous listeners' behaviour, kept deliberately; the frozen chord rule says ⌘K / Ctrl+K                                                                                                                                                               | rejected (pre-existing)                                                              |
| 8   | blind           | `/` and `/dashboard` get different `activeNavRoute`                                                                  | low     | no Dashboard nav item exists today; Epic 87's rail (87.3/87.4) adds it with "also active on `/`"                                                                                                                                                                         | defer (87.3/87.4)                                                                    |
| 9   | blind           | First-segment match can mark sibling items current                                                                   | low     | no nav item has a multi-segment path today; Epic 87 owns "exactly one current item"                                                                                                                                                                                      | defer (87.3/87.4, same entry)                                                        |
| 10  | blind+edge      | Drawer entity type still derived from the pathname                                                                   | low     | kept deliberately by this spec's Never; deferred from 86.3                                                                                                                                                                                                               | rejected (intent; already deferred)                                                  |
| 11  | blind           | `isCompaniesPage` prefix match; `/organizations/o-1` test row is not a real route                                    | low     | no `/companies-*` route exists; the row only exercises the helper                                                                                                                                                                                                        | rejected                                                                             |
| 12  | blind           | `ShellPage` not used to type the AI panel's `currentPage`; `contact-detail`/`graph` fall back to generic suggestions | low     | pre-existing (`contact-detail` was already passed); typing the panel is outside this story                                                                                                                                                                               | rejected (pre-existing)                                                              |
| 13  | edge            | Reopening during the exit animation captures the palette input as the return target                                  | low     | needs ⌘K twice within ~200ms; the fix adds a guard                                                                                                                                                                                                                       | rejected                                                                             |
| 14  | edge            | `/contacts/` (trailing slash) reports `contact-detail` with a null entity                                            | low     | the same helper fed the panel before; HashRouter does not produce that path in normal navigation                                                                                                                                                                         | rejected (pre-existing)                                                              |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/hooks/ui src/renderer/src/hooks tests/unit/renderer tests/unit/components/CommandPalette tests/unit/components/sidebar src/renderer/src/components/sidebar src/renderer/src/layout src/renderer/src/graph-mode` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
