---
title: 'Lot L: graph keyboard model, focus restore and Escape in text fields (DW-246, 247, 248, 249)'
type: 'bugfix'
created: '2026-11-24'
status: 'done'
route: 'dispatch'
review_loop_iteration: 1
baseline_commit: '280c2386573902658b63c64a6ec1484809a0f23d'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The graph context menus declare `role="menu"` but only handle Escape and Tab, and they put non-item content (the header, and the edge menu's evidence) inside the menu, where screen readers in menu mode skip it. When a menu item is chosen, or when Escape closes the search overlay or node detail, focus drops to `<body>`. Focus is not restored when the element that had focus before the menu opened is gone. Escape typed in a text field outside the graph, such as the search box on Classic `/network`, clears the graph instead of the field. Finally, the rule that the graph's Escape is a single `window` capture listener is not documented for renderer authors.

**Approach:** Give both menus the WAI-ARIA menu keyboard model, with only items and separators inside `role="menu"`. Restore focus on every close path, falling back to the graph container. Have the graph's Escape yield when the target is a text field that is not in a graph overlay, and teach the Network search box to clear itself on Escape. Document the listener rule in `src/renderer/CLAUDE.md`.

## Boundaries & Constraints

**Always:**

- **Menus, on open:** focus lands on the first `menuitem`.
- **Menus, keys:**
  - ArrowDown and ArrowUp move between items and wrap around.
  - Home and End go to the first and last item.
  - Tab and focus-out still close the menu.
  - Escape still closes only the menu and restores focus.
- **Menus, structure:**
  - Dividers are `role="separator"`.
  - The header and the evidence text sit outside `role="menu"`, but inside the same positioned wrapper. A click on them does not close the menu.
  - The menu is labelled by `aria-label`. The edge menu also references the evidence through `aria-describedby`.
- **Focus restore:**
  - After a menu item is chosen, focus returns to the element focused before the menu opened.
  - If that element is gone, or was `<body>`, focus goes to the graph container. That container is `sigma-canvas-container`, made programmatically focusable with `tabIndex={-1}` and given an accessible label.
- **Escape closing an overlay:** when the graph's Escape closes the search overlay or node detail and focus is left on `<body>`, focus moves to the graph container.
- **Escape in a text field:** the graph's Escape does nothing when `isTextEntryTarget(event.target)` and the target is not inside `[data-graph-overlay]`. Escape in the graph search overlay's input still closes the overlay.
- **Network search box:**
  - Escape with a non-empty query clears only the query and closes the results list; focus stays in the input. It does not deselect the entity and does not remount the graph. Decision (user, 2026-11-24, review loop 1): Escape must not call `onClearSearch`, which on `/network` is `clearSelection` (deselects and calls `refresh()`, remounting the graph). The clear button keeps calling `onClearSearch` as today.
  - Its clear button's `aria-label` becomes `t('accessibility.clearSearch')`. It currently reuses the placeholder, which is a broken window.
- **Strings:** all user-facing strings go through i18n. If a new key is needed, add it to en, fr and `tests/setup/i18n-setup.ts`.

**Never:**

- Do not change which menu actions exist or what they do.
- Do not add a second Escape listener, and do not use `stopPropagation` to shield anything.
- Do not move node detail or the search overlay to Radix.

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/RelationshipGraph/useContextMenuDismiss.ts` -- shared open/close hook (focus capture in `previousFocusRef`, Escape restore, focus-out and outside-click close).
  - Extend it with the arrow, Home and End navigation over `[role="menuitem"]` in the menu.
  - On open, focus the first item rather than the container.
  - Add an optional fallback-focus getter, used when the captured element is not connected or is `<body>`.
  - Return a `restoreFocus()` so hosts can restore after an item action. Item actions must call it after `onClose`.
  - Keep "each open closes once" and the re-target logic.
  - Items are `tabIndex={-1}` (roving focus is by arrow keys), so Tab from any item leaves the wrapper and the focus-out close fires. The navigation handler ignores keys with Ctrl, Meta or Alt held and events already `defaultPrevented`.
- `src/renderer/src/components/RelationshipGraph/EntityContextMenu.tsx` -- split into an outer positioned wrapper (ref for the hook) holding the header, plus an inner `role="menu"` holding the items.
  - The `border-t` divider gets `role="separator"`.
  - Each item click runs its action, then restores focus.
- `src/renderer/src/components/RelationshipGraph/EdgeContextMenu.tsx` -- same split: the evidence `<p>` (with an id) and the header move outside the menu, and the menu gets `aria-describedby` set to that id.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx:612` -- the container div gets `tabIndex={-1}` and an `aria-label`.
  - Pass the fallback getter (`() => containerRef.current`) to both menus.
  - `:648-675` render site: menu actions keep calling `setContextMenu(null)` / `closeInferredEdgeMenu`. Focus restore is the menu's job.
- `src/renderer/src/components/RelationshipGraph/useGraphEscape.ts` -- add the `isTextEntryTarget` + `[data-graph-overlay]` exemption before the front-layer check, and update the header doc.
  - The text-field yield applies only to text-like targets: an `input` whose `type` is checkbox, radio, range, button, submit, reset, color or file does not yield (`isTextEntryTarget` stays unchanged; filter locally).
  - The deferred focus fallback's `requestAnimationFrame` handle is cancelled on hook cleanup and when a newer press schedules another.
  - Add an optional `focusFallback: () => void` option, called after a press that closed the overlay or node detail. It defers with `requestAnimationFrame` until the overlay unmounts, then focuses only if `document.activeElement` is `<body>` or null.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx:243` -- pass `focusFallback`. The view finds the container through its own root ref with `querySelector('[data-testid="sigma-canvas-container"]')`.
- `src/renderer/src/hooks/ui/isTextEntryTarget.ts` -- reuse it as is.
- `src/renderer/src/pages/Network/components/SearchInput.tsx` -- add an Escape `onKeyDown` on the input (skip when `event.nativeEvent.isComposing` or `event.repeat`) that calls a new required prop `onClearQuery`, and fix the clear button's label. Delete the never-passed `disabled` prop of `ContextMenuItem` while in the menus (no caller passes it).
- `src/renderer/src/pages/Network.tsx:86-108` -- pass `onClearQuery` = clear the query (`setSearchQuery('')`) and close results (`setShowResults(false)`); no `setSelectedEntityId`, no `refresh()`. `onClearSearch={clearSelection}` stays for the clear button.
- `src/renderer/CLAUDE.md` -- one short rule:
  - The graph's Escape is one `window` capture listener (`useGraphEscape`), so `stopPropagation()` shields nothing.
  - A layer in front of or beside the graph must register presence (`useModalPresence` / `useLayerPresence`) or carry a yield marker (`data-shell-panel`, `data-shell-popover`, `role="menu"`, `role="dialog"` without `data-graph-overlay`).
  - Text fields outside graph overlays keep their Escape.
- Tests:
  - `components/RelationshipGraph/__tests__/graphContextMenus.test.tsx` (menus).
  - `components/RelationshipGraph/__tests__/useGraphEscape.test.tsx` (Escape).
  - A SearchInput test: find the existing one, or add one under `tests/unit/`.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- close DW-246 to DW-249.

## Tasks & Acceptance

**Execution:**

- [x] `useContextMenuDismiss.ts` -- add the keyboard model, first-item focus, fallback focus and `restoreFocus` -- DW-246/247
- [x] `EntityContextMenu.tsx`, `EdgeContextMenu.tsx` -- restructure the menu, add separators and `aria-describedby`, restore focus after item actions -- DW-246/247
- [x] `SigmaGraphCanvas.tsx` -- make the container focusable and labelled, and wire the fallback -- DW-247
- [x] `useGraphEscape.ts`, `KnowledgeGraphView.tsx` -- add the text-entry yield and the overlay-close focus fallback -- DW-247/248
- [x] `SearchInput.tsx` -- Escape clears the query; fix the clear button's label -- DW-248
- [x] `src/renderer/CLAUDE.md` -- add the listener rule -- DW-249
- [x] Tests in the files named in the Code Map -- at least one test per acceptance criterion below
- [x] Tests (review loop 1) -- Tab from the _first_ item closes the menu; a `KnowledgeGraphView.sigma` test that right-clicks a node with focus on `<body>`, chooses an item, and asserts focus on `sigma-canvas-container` (same for Escape); a Network test proving Escape in the search box calls `onClearQuery` and not `onClearSearch`, keeps the selected entity and does not remount the graph (render `pages/Network.tsx` if practical, else `SearchInput` with spies on both callbacks); Escape on a focused checkbox outside overlays still clears the graph; IME-composing Escape leaves the query.

**Acceptance Criteria:**

- **Menu open:** given an open entity menu, when it opens, then the first item has focus.
- **Arrow keys:** ArrowDown on the last item wraps to the first, and ArrowUp on the first wraps to the last.
- **Home and End:** Home and End go to the first and last item.
- **Edge menu structure:** given the edge menu, then the evidence is not a descendant of `role="menu"`, the menu's `aria-describedby` resolves to it, and the divider is `role="separator"`.
- **Item chosen:** given focus was on element E before the menu opened, when an item is clicked, then focus returns to E. If E was removed, focus goes to the graph container.
- **Escape closes an overlay:** given graph mode with the search overlay open, when Escape closes it, then `document.activeElement` is the graph container. The same holds for node detail.
- **Text field outside the graph:** given focus in the Network search input with a query and a focused graph node, when Escape is pressed, then the query clears, the graph focus and selection are unchanged, and the input keeps focus.
- **Graph search input:** given focus in the graph search overlay's input, when Escape is pressed, then the overlay closes, as it does today.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: clean
- `npx vitest run src/renderer/src/components/RelationshipGraph tests/unit/renderer src/renderer/src/pages/Network tests/unit/pages` -- expected: all pass
- `npm run check:components` -- expected: no size violations

## Implementation Notes

- `restoreFocus()` closes the menu (`onClose`, once per open) and then moves focus, so an item handler is `action(); restoreFocus()`. The focus-out the restore causes does not call `onClose` a second time.
- If you click the header or the evidence, the wrapper (`tabIndex={-1}`) takes focus, and a `focusin` handler sends it back to the first item. Focus therefore stays inside `role="menu"`, so the graph's Escape still yields and the arrow keys keep working.
- The edge menu's divider sits between the evidence and the menu, outside `role="menu"`. The entity menu's divider before Delete is inside it.
- The container's label reuses the existing key `graphMode.canvas.label`, which is already in en, fr and the test setup. The only key added to the test setup is `accessibility.clearSearch`, which was already in en and fr. The container has `role="group"`, so its `aria-label` is valid.
- `SigmaGraphCanvas.tsx` was at 497/500 code lines. A pointless `useMemo` around the boolean `hasSeedNodes` was removed to make room, and the file is now at 499/500.

## Spec Change Log

- **Review loop 1 (2026-11-24).** Trigger: verification-gap + edge-case + blind reviewers found that Escape in the Network search box calls `onClearSearch` = `clearSelection`, which deselects and remounts the graph — contradicting the AC. Intent gap resolved by the user: Escape clears only the query and closes the results (frozen block amended). Also amended (bad_spec): items `tabIndex={-1}` so Tab closes the menu (code deviated from the frozen "Tab still closes"); modifier/`defaultPrevented` guard on menu navigation; non-text `input` types do not trigger the graph's text-field yield; the deferred focus-fallback frame is cancelled on cleanup/re-press; IME/repeat guard on the search box's Escape; dead `disabled` prop deleted; added canvas-level fallback and Network-wired tests. Known-bad state avoided: the search box's Escape resetting the graph, Tab cycling inside an open menu, a stale frame stealing focus after unmount. **KEEP:** the first-pass implementation (saved as `.scratch/lotl-pass1.diff`) was otherwise sound and should be reused — wrapper + inner `role="menu"` split, `role="separator"`, `useId` evidence + `aria-describedby`, `restoreFocus()` returned by the hook with `getFocusFallback`, the `focusin` hand-back to the first item, `role="group"` + `tabIndex={-1}` + `tGraphMode('canvas.label')` on the container, `scheduleFocusFallback` after overlay/detail close, `KnowledgeGraphView` root-ref fallback, the `src/renderer/CLAUDE.md` rule, the i18n-setup key, the clear-button label fix, the DW-246..249 ledger closures, and all first-pass tests.

## Review Triage Log

| #   | Source                       | Finding                                                                      | Verdict | Evidence                                                                                                                                                                                       | Route                                    |
| --- | ---------------------------- | ---------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | verification-gap + edge-case | Network Escape calls `clearSelection` (deselect + `refresh()` remount)       | high    | `Network.tsx:86-108` wires `onClearSearch={clearSelection}`; test stub hid it; contradicts AC "graph focus and selection unchanged"                                                            | intent_gap → user chose query-only clear |
| 2   | blind                        | Tab moves between native-button items, menu never closes                     | medium  | Items lack `tabIndex={-1}`; `handleFocusOut` sees `relatedTarget` inside the wrapper                                                                                                           | bad_spec                                 |
| 3   | verification-gap + blind     | no canvas-level test of `getFocusFallback={() => containerRef.current}`      | medium  | Only hand-made div in menu tests; deleting the prop fails nothing                                                                                                                              | bad_spec (test added)                    |
| 4   | edge-case                    | text-field yield also catches checkbox/radio/range inputs                    | medium  | `isTextEntryTarget` matches every `input`; Escape on a focused checkbox stops clearing the graph                                                                                               | bad_spec                                 |
| 5   | blind + edge-case            | search-box Escape lacks IME/repeat guard                                     | low     | No `isComposing` check; IME cancel would wipe the query                                                                                                                                        | bad_spec                                 |
| 6   | blind                        | deferred focus-fallback frame never cancelled                                | low     | `requestAnimationFrame` handle dropped; can fire after unmount                                                                                                                                 | bad_spec                                 |
| 7   | edge-case                    | menu navigation swallows modified keys / ignores `defaultPrevented`          | low     | No modifier guard in `handleNavigation`                                                                                                                                                        | bad_spec                                 |
| 8   | blind + edge-case            | disabled items would stall arrow navigation                                  | low     | No caller passes `disabled`; dead prop → delete it                                                                                                                                             | bad_spec                                 |
| 9   | blind                        | menu closed twice (host `setContextMenu(null)` + `restoreFocus` → `onClose`) | false   | Both set state to null (idempotent); hook's `closedRef` keeps `onClose` single per open                                                                                                        | reject                                   |
| 10  | blind                        | restore after navigate/view-details competes with new surface                | false   | Navigate unmounts the page (focus on a removed node is a no-op); view-details had focus dropping to `<body>` before, now lands on the prior element/canvas — no regression                     | reject                                   |
| 11  | blind                        | other text fields beside the graph now own Escape                            | false   | That is the frozen intent (text fields keep their Escape); shell panels already yielded                                                                                                        | reject                                   |
| 12  | blind                        | fallback found via `data-testid` query                                       | low     | Rename risk only; a ref would add props to a 499/500-line file; rarely met                                                                                                                     | reject                                   |
| 13  | blind + edge-case            | canvas container focus ring / `activeElement` side effects                   | false   | Ring shows only on keyboard-driven focus-visible, which is the required indicator; no code checks `activeElement === body` besides the fallback itself, which runs only after an overlay close | reject                                   |
| 14  | blind                        | `aria-label` duplicates the visible header                                   | low     | Cosmetic double announcement; switching to `aria-labelledby` contradicts the frozen "labelled by `aria-label`"                                                                                 | reject                                   |
| 15  | edge-case                    | action throwing skips `restoreFocus`                                         | low     | Actions are state setters that do not throw; rarely met, adds try/finally                                                                                                                      | reject                                   |
| 16  | edge-case                    | menus without fallback in other hosts                                        | false   | `SigmaGraphCanvas` is the only host (grep)                                                                                                                                                     | reject                                   |
| 17  | blind                        | real `GraphSearchOverlay` input Escape untested                              | false   | `graph-mode/__tests__/GraphSearchOverlay.escape.test.tsx:91-109` covers it                                                                                                                     | reject                                   |
| 18  | blind                        | DW entries closed before review / stale `triaged:` lines                     | false   | Closures land in the commit after review; prior closed entries keep their triage history                                                                                                       | reject                                   |
| 19  | blind                        | 4 positional params on the hook                                              | low     | Under `max-params` (5); options object not needed now                                                                                                                                          | reject                                   |
| 20  | blind                        | `SigmaGraphCanvas.tsx` at 499/500 code lines                                 | low     | Pre-existing pressure; next edit trips `check:components`                                                                                                                                      | defer                                    |

**Review pass 2 (review_loop_iteration 1):**

| #   | Source                       | Finding                                                                             | Verdict | Evidence                                                                                                                                         | Route                  |
| --- | ---------------------------- | ----------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| 21  | verification-gap + edge-case | `<select>` / non-input `role="combobox"` trigger yields like a text field           | medium  | `isTextEntryTarget` matches both; the non-text exception only checks `HTMLInputElement` types                                                    | patch                  |
| 22  | edge-case                    | `input type="image"` missing from non-text types                                    | low     | Not in `NON_TEXT_INPUT_TYPES`; one-word fix                                                                                                      | patch                  |
| 23  | edge-case + blind            | Escape in an empty text field beside the graph is a dead key                        | low     | Matches the frozen rule (graph yields to any text field outside overlays); before, it cleared the graph; changing it needs a new intent decision | reject (noted to user) |
| 24  | edge-case + blind            | `restoreFocus` falls through when the previous element is connected but unfocusable | low     | Only `isConnected` is checked; `focus()` on a disabled element is a no-op; direct guard                                                          | patch                  |
| 25  | edge-case                    | previous focus is an SVG element                                                    | false   | No focusable SVG precedes the graph menus; `HTMLElement` guard sends such a case to the canvas, which is still a valid restore                   | reject                 |
| 26  | edge-case                    | `focusFallback` finds no container while the canvas is not shown                    | low     | Overlays close only on a mounted canvas in practice; rarely met                                                                                  | reject                 |
| 27  | verification-gap             | item restore tested only on `menuitem[0]`                                           | medium  | `run(onNavigate/onDelete/onDismiss)` regressions would pass all tests                                                                            | patch (tests)          |
| 28  | blind                        | Network "closes the results" assertion can't fail                                   | low     | Picking already closes results; `clearQuery`'s `setShowResults(false)` untested                                                                  | patch (test)           |
| 29  | blind                        | edge-menu evidence click untested; header test focuses wrapper by hand              | low     | Shared test uses `firstElementChild` (the header) only                                                                                           | patch (test)           |
| 30  | blind                        | docs claim the full WAI-ARIA model; no typeahead                                    | low     | Hook doc and DW-246 resolution overstate                                                                                                         | patch (reword)         |
| 31  | blind                        | edge-menu separator sits outside `role="menu"`                                      | low     | Frozen block requires dividers be `role="separator"`; decorative noise only                                                                      | reject                 |
| 32  | blind                        | `src/renderer/CLAUDE.md` rule omits non-text-input and own-Escape traps             | low     | Agent-context file                                                                                                                               | defer                  |
| 33  | blind                        | triage #20 defer has no ledger entry yet                                            | false   | Defer entries are written at the end of triage (this pass)                                                                                       | reject                 |
| 34  | blind                        | Code Map lists the `disabled` deletion under the wrong file                         | false   | Fix would edit this spec                                                                                                                         | reject                 |
| —   | blind                        | "View details" restores away from the opened panel                                  | carried | carried #10 — false                                                                                                                              | reject                 |
| —   | blind                        | production fallback via `data-testid`                                               | carried | carried #12 — low                                                                                                                                | reject                 |
| —   | blind                        | no explicit focus style on the canvas container                                     | carried | carried #13 — false                                                                                                                              | reject                 |
| —   | blind                        | closed DW entries keep stale `triaged:` lines                                       | carried | carried #18 — false                                                                                                                              | reject                 |
| —   | blind                        | two optional positional params on the hook                                          | carried | carried #19 — low                                                                                                                                | reject                 |
