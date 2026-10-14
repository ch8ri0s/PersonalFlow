---
title: 'Story 86.2 — One modal-open signal and one text-entry check'
type: 'refactor'
created: '2026-10-13'
status: 'done'
baseline_commit: 'c5f84c5336e5d2de506cc1b675eb2ad5d9d2d4ba'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The command palette's open state lives in a per-layout hook, nothing records whether a modal or a popover/menu is open, and Graph-mode shortcuts use their own narrow "is the user typing" check — so later shell shortcuts (⌘B, Escape, the LinkedIn native view) have no single signal to agree on.

**Approach:** Move palette state into `modalSlice`, add counted presence for modals (`modalCount` / `useModalPresence`) and for non-modal layers (`layerCount` / `useLayerPresence`) fed by the shared primitives, expose `selectModalOpen` / `selectLayerOpen`, and add one text-entry predicate `isTextEntryTarget` that replaces the graph hook's check (Story 86.2, AR7, AR15, NFR-A1).

## Boundaries & Constraints

**Always:**

- `modalSlice` gains `commandPaletteOpen`, `setCommandPaletteOpen(open: boolean)`, `toggleCommandPalette()`, `modalCount`, `layerCount`, and counter actions (increment/decrement for each; decrement clamps at 0). Slice style as today (`set(partial, false, 'actionName')`); types in `stores/ui/types.ts`.
- `selectModalOpen = modalCount > 0 || commandPaletteOpen`; `selectLayerOpen = layerCount > 0`; `selectModalOpen` ignores `layerCount`. Both in `stores/ui/selectors.ts`, re-exported from `stores/uiStore.ts`.
- `hooks/ui/useModalPresence.ts` and `hooks/ui/useLayerPresence.ts`: `(open: boolean) => void`; while `open` is true the count holds +1, released on close or unmount; never double-counts across re-renders.
- Callers of `useModalPresence`: the shadcn `Dialog` and `AlertDialog` roots (`ui/shadcn/dialog.tsx`, `alert-dialog.tsx`), `ui/ConfirmationModal` (`isOpen`), `UndoConfirmationDialog` (visible = `open && merge`), `ConflictResolutionDialog` (always `true` while mounted). Callers of `useLayerPresence`: `ui/Popover.tsx` root (its resolved `open`) and the shadcn `DropdownMenu` root. Tooltips, `NodeDetailOverlay`, `GraphSearchOverlay` and `GraphHiddenCountChip` call neither.
- The shadcn roots become thin wrappers around the Radix `Root` that keep the same props and behaviour, and work both controlled (`open` prop) and uncontrolled (mirror `defaultOpen` + every `onOpenChange` into local state, still forwarding `onOpenChange`). All 10 `DropdownMenu` call sites are uncontrolled.
- `useCommandPalette` reads and writes the slice (no local state); its single ⌘K `window` keydown listener stays and calls `toggleCommandPalette()` (Story 86.4 moves it). It returns `{ isOpen, open, close, toggle, setOpen }` from the slice; the unused `initialOpen` / `onOpen` / `onClose` options are removed. `AppLayout` and `GraphLayout` keep calling it, so the content-area trigger (`content-command-palette-trigger`), the Graph-mode palette and ⌘K all drive the same state.
- `hooks/ui/isTextEntryTarget.ts` — `isTextEntryTarget(target: EventTarget | null): boolean`: true when the target is an `Element` and it or an ancestor matches `input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror`. It imports nothing from `graph-mode/`. `useGraphModeKeyboard` uses it; its `isEditableTarget` is deleted.

**Never:**

- No DOM query for `aria-modal` (or `role="dialog"`) to decide whether a modal is open.
- Do not move ⌘K or ⌘⇧A into a shell listener (Story 86.4); no ⌘B (87.8); no consumer of `selectLayerOpen` yet (first is 87.5).
- Do not migrate the other inline typing checks (`useBatchKeyboardShortcuts`, `useContactUndoKeyboard`, `useEditableField`) — out of scope.
- Do not change dialog/menu visuals, focus behaviour or the props of any call site.

## I/O & Edge-Case Matrix

| Scenario                | Input / State                                                                  | Expected Output / Behavior                                                  | Error Handling |
| ----------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | -------------- |
| Nested modals           | dialog A opens, then B inside it, then both close                              | `modalCount` 1 → 2 → 0; `selectModalOpen` true until 0                      | N/A            |
| Unmount while open      | an open dialog/menu unmounts                                                   | count drops by 1                                                            | N/A            |
| Over-release            | decrement with count already 0                                                 | stays 0                                                                     | N/A            |
| Palette only            | `commandPaletteOpen` true, `modalCount` 0                                      | `selectModalOpen` true                                                      | N/A            |
| Layers together         | popover and menu open, then close                                              | `layerCount` 2 → 0; `selectModalOpen` false throughout                      | N/A            |
| Tooltip                 | a tooltip open                                                                 | `selectLayerOpen` false                                                     | N/A            |
| Uncontrolled menu       | `<DropdownMenu>` with no `open`, opened by its trigger                         | `layerCount` 1 while open, 0 after close                                    | N/A            |
| Typing target           | target in each selector, or a child of one (e.g. a span inside `.ProseMirror`) | `isTextEntryTarget` true; plain div / button / `null` / non-Element → false | N/A            |
| Graph keys while typing | Graph-mode shortcut key pressed in an input                                    | ignored, as today                                                           | N/A            |

</frozen-after-approval>

## Code Map

- `src/renderer/src/stores/ui/modalSlice.ts:9-94` + `types.ts:136-162` (`ModalSlice`) -- add fields/actions; selectors in `selectors.ts`; composition and re-exports in `stores/uiStore.ts`.
- `src/renderer/src/hooks/ui/useCommandPalette.ts:15-119` -- local `useState` (:57), toggle/open/close/setOpen (:59-91), ⌘K listener (:94-105), barrel `hooks/ui/index.ts:61-65` (update exported option types).
- Consumers: `layout/AppLayout.tsx:87-88,240-244,326-329`, `graph-mode/GraphLayout.tsx:54-55,178-181` -- unchanged call shape (`isOpen`, `setOpen`).
- `src/renderer/src/ui/shadcn/dialog.tsx:7`, `alert-dialog.tsx:12`, `dropdown-menu.tsx:12` -- `X = Primitive.Root` re-exports; replace with wrappers (keep `displayName`). These files are ESLint-ignored but in diff-coverage scope: unit-test the wrappers.
- `src/renderer/src/ui/Popover.tsx:35-48` -- resolved `open` (controlled ?? internal); call `useLayerPresence(open)` in the root.
- `src/renderer/src/ui/ConfirmationModal.tsx:8,46` -- `isOpen`; `components/DuplicateManagement/UndoConfirmationDialog.tsx:14,75` -- renders when `open && merge`; `components/settings/panels/ConflictResolutionDialog.tsx:26-32` -- no open prop (test-only consumer today).
- `src/renderer/src/graph-mode/hooks/useGraphModeKeyboard.ts:14-21,53` -- `isEditableTarget` (tag INPUT/TEXTAREA/isContentEditable); test `graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts`.
- Tests to update: `tests/unit/hooks/ui/useCommandPalette.test.ts` (18 tests built on the removed options — rewrite against the slice). Mocks returning `{ isOpen:false, setOpen }` in `tests/unit/renderer/components/AppLayout.test.tsx:40` and `SidebarModeSwitch.test.tsx:31` keep working.
- Test placement: happy-dom project covers `tests/unit/{components,renderer,hooks,stores}/**` and `src/renderer/**`; `renderHook` from `@testing-library/react` is the norm.

## Tasks & Acceptance

**Execution:**

- [x] `stores/ui/modalSlice.ts`, `types.ts`, `selectors.ts`, `uiStore.ts` -- palette state, counters, `selectModalOpen`, `selectLayerOpen`.
- [x] `hooks/ui/useModalPresence.ts`, `hooks/ui/useLayerPresence.ts` -- presence hooks.
- [x] `ui/shadcn/dialog.tsx`, `alert-dialog.tsx`, `dropdown-menu.tsx`, `ui/Popover.tsx`, `ui/ConfirmationModal.tsx`, `UndoConfirmationDialog.tsx`, `ConflictResolutionDialog.tsx` -- wire presence.
- [x] `hooks/ui/useCommandPalette.ts` (+ barrel) -- slice-backed; listener calls `toggleCommandPalette()`.
- [x] `hooks/ui/isTextEntryTarget.ts`, `graph-mode/hooks/useGraphModeKeyboard.ts` -- predicate; delete `isEditableTarget`.
- [x] Tests -- every I/O matrix row; slice actions and selectors; each wrapper controlled and uncontrolled; `useCommandPalette` (two instances share state, ⌘K toggles the slice, `setOpen`); each selector of the predicate plus ancestor and negative cases; the graph keyboard hook still ignores keys in an input.

**Acceptance Criteria:**

- Given the content-area trigger in Classic and the palette in Graph mode, when either opens the palette or ⌘K is pressed, then `commandPaletteOpen` in `uiStore` is the state both read.
- Given the renderer source, when `grep -rn "aria-modal" src/renderer/src | grep -v "aria-modal=\|'aria-modal'"` runs, then no code reads it to decide modal state.
- Given `useGraphModeKeyboard`, when `grep -rn "isEditableTarget" src/renderer/src` runs, then nothing matches.

## Implementation Notes

- Planning (2026-10-13): spec over the 1,600-token guideline, kept whole — one story with fixed ACs spanning one signal; no open questions. Decisions: shadcn roots become wrappers that mirror open state (controlled and uncontrolled — every `DropdownMenu` site is uncontrolled); `useCommandPalette` drops its unused `initialOpen`/`onOpen`/`onClose` options; the layouts keep calling the hook so its ⌘K listener stays until 86.4. Checkpoint 1 approved autonomously under Olivier's `/goal` run.
- Implementation (2026-10-13): the three Radix roots share one factory, `ui/withOpenPresence.tsx` (`withOpenPresence(Root, usePresence)`), instead of three copies of the controlled/uncontrolled mirror; the shadcn files stay one-liners and the logic sits outside the ESLint-ignored `ui/shadcn/`. The presence hooks write through `useUIStore.getState()` in an effect keyed on `open` only, so they never subscribe or re-render. `CommandPalette.test.tsx`'s hand-rolled `uiStore` mock gained `incrementModalCount` / `decrementModalCount`, because the palette renders inside the shadcn `Dialog`.

- Review pass 1 patches (2026-10-14): `MergePreviewPanel`, `DuplicateWarningModal` and `StreamlinedConfirmationDialog` feed `modalCount` with the condition they render under; shadcn `Select` joins `layerCount` via `withOpenPresence`; the wrapper mirrors open state only while uncontrolled; `UndoConfirmationDialog` computes `visible` once; `ConflictResolutionDialog` comment states its contract. The patch agent was killed at process exit after the source fixes; the missing `Select` presence tests were added by the orchestrator. Final verification: typecheck, lint, 1,453 tests (89 files), check:components, check:circular all exit 0.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-13): blind-hunter (11), edge-case-hunter (6), verification-gap (0).

| #   | Layer      | Finding                                                                                                                            | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                   | Route                                                                                           |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 1   | blind      | Hand-rolled full-screen modals never feed `modalCount`                                                                             | medium  | `MergePreviewPanel.tsx:115` (mounted to show, `SideBySideComparisonView.tsx:148`), `DuplicateWarningModal.tsx:190` (`open`), `StreamlinedConfirmationDialog.tsx:89` (`open`, inside the add-contact modal) draw `fixed inset-0 … z-50` overlays without the shared `Dialog`; `selectModalOpen` stays false while they are up, against AD-115 "every modal primitive feeds `modalCount`". `Welcome.tsx:142` is a click-catcher, not a modal | patch                                                                                           |
| 2   | blind+edge | shadcn `Select` (a Radix popper layer) and other floating layers never feed `layerCount`                                           | medium  | `ui/shadcn/select.tsx:11` is a bare `SelectPrimitive.Root`, used in 8 files; the harm lands with the first `selectLayerOpen` consumer (87.5). `Select` is the same one-line wrap as `DropdownMenu`                                                                                                                                                                                                                                         | patch (Select); defer (tippy WikiLink popup, hand-rolled `role="menu"`/`listbox` layers → 87.5) |
| 3   | blind+edge | Two mounted `useCommandPalette` callers make ⌘K toggle twice                                                                       | low     | real only if two layouts mount together; `AppRoutes` mounts exactly one, and Story 86.4 moves ⌘K to one shell listener; the fix (split hook / module listener) is more than a direct correction                                                                                                                                                                                                                                            | rejected (86.4 consolidates)                                                                    |
| 4   | blind+edge | `isTextEntryTarget` misses bare / empty / `plaintext-only` `contenteditable` that `isContentEditable` caught                       | low     | no such element exists: the only `contenteditable` in the renderer is TipTap's `"true"` (and a `"false"` WikiLink chip); undemonstrated state                                                                                                                                                                                                                                                                                              | rejected                                                                                        |
| 5   | blind+edge | `input` matches checkboxes, radios, ranges, buttons                                                                                | low     | the deleted `isEditableTarget` matched every `INPUT` too, so no graph regression; the selector list is the recorded decision (frozen)                                                                                                                                                                                                                                                                                                      | rejected (intent)                                                                               |
| 6   | blind      | No architecture guard for "one modal signal / one typing check"                                                                    | low     | true; a guard test is new surface beyond a direct correction                                                                                                                                                                                                                                                                                                                                                                               | rejected                                                                                        |
| 7   | blind      | Over-release clamps silently; raw counter actions are public                                                                       | low     | a design preference; no caller misuses them; the fix is a new API                                                                                                                                                                                                                                                                                                                                                                          | rejected                                                                                        |
| 8   | blind+edge | `withOpenPresence` mirrors open state even when controlled; drifts on a controlled→uncontrolled switch                             | low     | `handleOpenChange` always calls `setMirroredOpen`; direct correction (mirror only while `open === undefined`)                                                                                                                                                                                                                                                                                                                              | patch                                                                                           |
| 9   | blind      | Hand-rolled `uiStore` mocks without `getState` will break the first test that opens a layer                                        | medium  | 7 test files mock `stores/uiStore` without `getState`; presence hooks call `useUIStore.getState()` in an effect; fix is test-infra guidance in `tests/CLAUDE.md` (agent-context)                                                                                                                                                                                                                                                           | defer                                                                                           |
| 10  | blind      | The new rules are not in `src/renderer/CLAUDE.md`                                                                                  | low     | true; agent-context file                                                                                                                                                                                                                                                                                                                                                                                                                   | defer                                                                                           |
| 11  | blind      | `UndoConfirmationDialog` spells its visible condition twice; `ConflictResolutionDialog` comment cites a parent that does not exist | low     | `merge !== null` (presence) vs `!merge` (render) for `MergeHistory \| null` agree today but can drift; the component has no production consumer; direct corrections                                                                                                                                                                                                                                                                        | patch                                                                                           |
| 12  | edge       | Palette state no longer resets when a layout unmounts                                                                              | low     | every shell route mounts a `CommandPalette` bound to the same state, and every palette command closes it before navigating; no stuck-open path shown                                                                                                                                                                                                                                                                                       | rejected                                                                                        |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/hooks/ui tests/unit/stores src/renderer/src/stores src/renderer/src/hooks src/renderer/src/graph-mode tests/unit/components/ui tests/unit/renderer/components tests/unit/components/settings` -- expected: all pass
- `npm run check:components` and `npm run check:circular` -- expected: exit 0
