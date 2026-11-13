---
title: 'Story 87.6 — Hover and keyboard expand the rail by pushing content'
type: 'feature'
created: '2026-10-27'
status: 'done'
baseline_commit: '260b60f0e623c602fb02c0aef603060053aedee3'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-87-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The rail only shows labels when pinned; resting the pointer on it or tabbing into it does nothing, and nothing models narrow windows or the LinkedIn column's priority, so a stored `pinned` squeezes contact detail at 1024px.

**Approach:** Extend `navRailSlice` with intent facts, controller-committed transient state and viewport flags; add `useNavRailController` (mounted once by `AppShell`) that owns the 150/300ms timers, the single `resize` listener and every guard; make the frame push content by animating only its width to 264px with a shadowed flyout; route sidebar `Esc` through the shell keydown listener. Story 87.6 of `epics-app-shell-nav-rail.md` L977-1034 — its ACs are binding; AD-104..AD-107.

## Boundaries & Constraints

**Always:**

- Slice (`stores/ui/navRailSlice.ts`, types in `stores/ui/types.ts`): facts `pointerInside`, `focusInside`, `holdCount`; committed `hoverExpanded`, `focusLatch`, `transitioning`; `viewportNarrow` (`innerWidth < NAV_PIN_MIN_WIDTH`) and `viewportCompact` (`< NAV_DEFAULT_PINNED_MIN_WIDTH`) initialised synchronously and changed only by `viewportResized(width)`; persisted `expandOnHover` (`personalflow:sidebarExpandOnHover`, default `true`, raw `true`/`false` via `readPref`/`writePref`, default never written; a setter `setExpandOnHover` for 87.11). Intents: `pointerEntered`, `pointerLeft`, `focusEntered(fromOutside, focusVisible)`, `focusLeft`, `escapePressed`, `holdOpen`, `releaseHold` (counter, never below 0). Commits: `commitHoverExpanded`, `commitFocusLatch`, `commitTransitioning` — called only by the controller. No resize rewrites `sidebarMode`.
- `NavRailState` = `rail | hover-expanded | pinned`; `selectNavRailState`: `pinned` if `sidebarMode==='pinned' && !viewportNarrow && !(enhancementSidebarOpen && viewportCompact)`, else `hover-expanded` if `hoverExpanded || focusLatch`, else `rail`. The root's `data-state` shows it verbatim. Every consumer that branched on `rail` vs not (`isRail` in the frame, brand, footer, badge, legacy-id word, e2e `SidebarState`) treats `hover-expanded` like `pinned` for layout (264px, labels, lockup) except elevation.
- Controller (`components/sidebar/useNavRailController.ts` or `layout/`; respect AD-103 import direction): owns `setTimeout` for enter (150ms) and leave (300ms) and the single `window` `resize` listener calling `viewportResized`; guards re-checked when a timer fires: `selectModalOpen` freezes state and cancels a pending open; `expandOnHover` off blocks pointer, hot-zone and focus expansion; LinkedIn column (`enhancementSidebarOpen && viewportCompact`) blocks pointer and hot-zone but not focus; `holdCount > 0` blocks the leave collapse; `focusLatch` blocks the leave collapse. Pointer re-entry resets the leave timer. Unpin commits `hoverExpanded = pointerInside` and `focusLatch = focusInside && focusVisible` in the same tick. Below 1024px hover-expand still pushes.
- `AppShell` owns the sidebar root ref and passes it to `SidebarFrame` (which keeps using it for roving focus) and the controller.
- Frame: pointer enter/leave on the aside and on a 6px left-edge hot-zone strip (`--shell-edge-hotzone`; never the Menu button) call the pointer intents; one `focusin`/`focusout` handler calls `focusEntered(fromOutside, el.matches(':focus-visible'))` / `focusLeft` (a `relatedTarget` inside `[data-shell-popover]` counts as inside). Keyboard entry from outside with `:focus-visible` expands immediately and latches; a click-focus never latches; moves within never re-expand.
- `Esc`: a non-modifier `Escape` branch in `hooks/ui/useShellShortcuts.ts`'s single listener — when focus is inside the sidebar, `!event.defaultPrevented`, no modal or layer open, and state is `hover-expanded` — calls `escapePressed` (collapse, clear latch, focus stays on the item). `pinned` never collapses on Esc, navigation or pointer leave. No sidebar-local Esc handler; Graph's capture-phase handler (86.10) runs first.
- Push transition: only the aside's `width` transitions 64↔264px, 180ms ease-out; labels go from `display:none`-style hiding to opacity 0→1 + `translateX(-8px)`→0 over 180ms; `hover-expanded` alone gets the flyout shadow (DESIGN `sidebar-flyout` light/dark values as new `--shell-flyout-shadow*` tokens) and 10px right radius, toggled at the end of opening / start of closing; `prefers-reduced-motion: reduce` makes width and labels instant (delays unchanged). `data-sidebar-transitioning` on the root between its own `width` `transitionstart`/`transitionend` (filtered to the root), mirrored via `commitTransitioning`. Content column stays `flex-1 min-w-0`; no overlay at any width.
- Replace `components/ContactDetail/linkedin/useViewportCompact.ts`'s own media query with the slice's `viewportCompact` so one resize listener drives both.

**Never:**

- No ⌘B, pin button, pin selectors or `announce` (87.8); no width-based default (87.7); no settings UI or first-run hint (87.11); no `holdOpen` caller (Epic 88).
- Parts never call `setTimeout` for sidebar state or the commit actions.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                   | Expected Output / Behavior                                  | Error Handling                                                             |
| ----------------- | ----------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| Enter timer       | pointer rests 149ms / 150ms on rail or hot-zone | `rail` / `hover-expanded`                                   | crossing without resting: no change                                        |
| Leave timer       | pointer out 299ms / 300ms                       | `hover-expanded` / `rail`; re-entry resets                  | `holdCount>0` or latch: stays                                              |
| Keyboard entry    | Tab in from content (`:focus-visible`)          | immediate `hover-expanded`, latch set                       | click-focus: no latch                                                      |
| Esc               | focus on an item, hover-expanded                | `rail`, latch cleared, focus kept                           | `defaultPrevented` (graph) or modal/layer open: ignored; `pinned`: ignored |
| Narrow            | stored `pinned`, width 1023 / 1024              | `rail` / `pinned`; `sidebarMode` unchanged                  | N/A                                                                        |
| LinkedIn priority | stored `pinned`, 1024px, column open → closed   | `rail` (pointer/hot-zone blocked, focus allowed) → `pinned` | N/A                                                                        |
| Modal             | open timer pending, modal opens                 | timer cancelled, state frozen                               | N/A                                                                        |
| expandOnHover off | pointer rest / keyboard entry                   | stays `rail`                                                | N/A                                                                        |
| Reduced motion    | `prefers-reduced-motion: reduce`                | instant width/labels; delays unchanged                      | N/A                                                                        |
| Unpin             | pinned → unpin with pointer inside              | `hover-expanded`                                            | N/A                                                                        |

</frozen-after-approval>

## Code Map

- `src/renderer/src/stores/ui/navRailSlice.ts` (constants, `getInitialSidebarMode`, `togglePinned`), `stores/ui/types.ts` L66-74 (`NavRailState`), L153-173, L248-258; `stores/ui/selectors.ts` L14-33; `stores/ui/persistedPref.ts`.
- `src/renderer/src/layout/AppShell.tsx` L46-73 -- `useShellShortcuts`, `<SidebarFrame><RailBoundary/></SidebarFrame>`; add the ref + controller.
- `src/renderer/src/components/sidebar/SidebarFrame.tsx` L67-77 -- `rootRef`, aside classes, `isRail`; `RailNavItem.tsx` L37 (`legacyStateWord`), L102 and two more `group-data-[state=rail]/sidebar:hidden` label hides; `RailFooter.tsx`, `RailBadge.tsx`, `useRailRovingFocus.ts`.
- `src/renderer/src/hooks/ui/useShellShortcuts.ts` L26-58 (`matchShellShortcut` rejects non-modifier keys; add an Esc branch beside it); `hooks/ui/isTextEntryTarget.ts`.
- `src/renderer/src/components/RelationshipGraph/useGraphEscape.ts` L108-135 -- capture-phase graph Esc.
- `src/renderer/src/layout/ShellContent.tsx` -- `flex flex-1 flex-col min-w-0` (keep).
- `src/renderer/src/styles/globals.css` -- `--shell-edge-hotzone` L236, `--shell-overlay-shadow` L222, `--shell-radius-lg` L264; add flyout-shadow tokens and `--spacing-shell-edge-hotzone`.
- `src/renderer/src/components/ContactDetail/linkedin/useViewportCompact.ts`, `useLinkedInColumn.ts` L47.
- Tests: `stores/__tests__/navRailSlice.test.ts`, `layout/__tests__/SidebarFrame.test.tsx`, `SidebarFrame.keyboard.test.tsx`, `components/RelationshipGraph/__tests__/useGraphEscape.test.tsx`; e2e `tests/e2e/pages/SidebarPage.ts` L18-90, `tests/e2e/pages/ContactDetailPage.ts` L60-74, `tests/e2e/contacts/contact-linkedin-column.spec.ts` L121.

## Tasks & Acceptance

**Execution:**

- [x] Slice, types, selectors -- state, intents, commits, viewport, `expandOnHover`, new selector.
- [x] Controller + `AppShell` ref wiring; `useShellShortcuts` Esc branch.
- [x] Frame: hot-zone, pointer/focus handlers, transition, flyout elevation, transitioning attribute, label animation; `hover-expanded` treated as expanded layout everywhere.
- [x] `useViewportCompact` on the slice.
- [x] Unit tests with fake timers for every matrix row, plus graph Esc precedence.
- [x] e2e: `SidebarPage` knows `hover-expanded` (pin/unpin unaffected); new spec: hover-expand pushes content (aside 264px, content box shrinks, no overlap); stored `pinned` at 1024px + LinkedIn column stays `rail`, boxes don't intersect, `scrollWidth <= clientWidth`, closing re-applies `pinned`.

**Acceptance Criteria:**

- Given the running app at 1200px on the rail, when the pointer rests on it, then it expands by pushing the page and collapses 300ms after leaving.
- Given `npm run typecheck`, `npm run lint`, `npm run check:components` and the Story 87.2–87.5 e2e specs, when run, then all pass.

## Implementation Notes

- Controller at `components/sidebar/useNavRailController.ts` (spec option; the spine's seed names `hooks/ui/`). It reacts to slice facts through `useUIStore.subscribe`; two extra fact counters, `keyboardEntrySeq` and `escapeSeq`, carry the edge-triggered keyboard entry and `Esc` from intents to the controller without intents committing.
- Hot-zone (`RailHotZone`) is portalled to `<body>` (`fixed`, 6px) because the shell's inset container is `overflow-hidden` + `transform`; it is a React sibling of the `<aside>`, so moving between them fires leave/enter.
- Elevation is applied while `hover-expanded && !transitioning` (end of open / start of close). The `<aside>` gained `overflow-x-clip`. The AppShell inset container gained `data-testid="app-shell"` for the e2e overflow check.
- `useShellShortcuts(sidebarRef)` checks the Esc target against the shared root ref and calls `preventDefault()` when it collapses.

## Spec Change Log

- Review pass 1 (no loopback): the slice also carries `keyboardEntrySeq` / `escapeSeq` (edge-trigger counters so intents never commit), the aside gains `overflow-x-clip`, and `AppShell`'s inset container gains `data-testid="app-shell"` for e2e overflow checks. Additive; frozen intent unchanged.

## Review Triage Log

Pass 1 (blind / edge-case / verification-gap):

| #   | Finding                                                                                                                                                                                                                                             | Verdict     | Evidence                                                                                                  | Route                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | Pin keeps stale `hoverExpanded`/`focusLatch`; intents commit while effectively pinned; an effective unpin (narrowing, LinkedIn hold) skips the unpin rule, so the rail can surface `hover-expanded` with nothing to collapse it (blind ×2, edge ×3) | high        | `react()` only resets on `sidebarMode` unpin; `canPointerExpand`/`reactToFocus` ignore effective `pinned` | patch                      |
| 2   | Unpin bypasses `expandOnHover`/modal/LinkedIn guards (blind, edge)                                                                                                                                                                                  | medium      | `onUnpin` commits `pointerInside` unconditionally                                                         | patch (with 1)             |
| 3   | Modal opening clears a keyboard latch and collapses the rail behind it (blind, vg)                                                                                                                                                                  | medium      | `reactToFocus` clears latch on `focusInside` false without `selectModalOpen`                              | patch                      |
| 4   | Pointer resting through a modal / `expandOnHover` re-enable never expands (vg, edge)                                                                                                                                                                | low         | rearm path re-arms leave only                                                                             | patch                      |
| 5   | Flyout shadow flashes at the start of opening (blind, edge)                                                                                                                                                                                         | medium      | elevation gated on `!transitioning` before `transitionstart`                                              | patch                      |
| 6   | App switch (`focusout` with null `relatedTarget`) collapses a latched rail (edge)                                                                                                                                                                   | low         | `useSidebarIntents`                                                                                       | patch                      |
| 7   | Focus leaving via a `[data-shell-popover]` never registers as leaving (blind, edge)                                                                                                                                                                 | maybe-false | No production popover sets the attribute until Epic 88                                                    | defer                      |
| 8   | Focused footer control unmounts on Esc collapse / content swap, latch stuck (edge)                                                                                                                                                                  | maybe-false | `ActivitySection` is replaced in Epic 88                                                                  | defer                      |
| 9   | Menu button below 1024px silently flips the stored preference (edge)                                                                                                                                                                                | low         | Story 87.8 adds the disabled pin states                                                                   | reject (87.8)              |
| 10  | Error fallback `data-state` maps `hover-expanded` to `pinned` (vg, edge)                                                                                                                                                                            | low         | `RailBoundary.tsx:78`                                                                                     | patch                      |
| 11  | AppShell's shared ref wiring (Esc, transitioning) untested (vg)                                                                                                                                                                                     | medium      | tests use their own harness                                                                               | patch                      |
| 12  | Reduced-motion row untested for real (blind)                                                                                                                                                                                                        | low         | class-string check only                                                                                   | patch (e2e `emulateMedia`) |
| 13  | e2e misses timing, Tab-in/Esc; "pinning keeps it open" test is weak (blind, vg)                                                                                                                                                                     | low         | `sidebar-hover-expand.spec.ts`                                                                            | patch                      |
| 14  | Esc branch lacks `isComposing`/`repeat` guards (blind)                                                                                                                                                                                              | low         | `isSidebarEscape`                                                                                         | patch                      |
| 15  | Hot-zone always live (pinned, `expandOnHover` off) (blind)                                                                                                                                                                                          | low         | `RailHotZone`                                                                                             | patch                      |
| 16  | Turning `expandOnHover` off leaves an open flyout open (blind)                                                                                                                                                                                      | low         | No re-check                                                                                               | patch: collapse on disable |
| 17  | Transition listeners bound to the mount-time node (blind)                                                                                                                                                                                           | low         | Aside never remounts today                                                                                | reject                     |
| 18  | `useViewportCompact` depends on the shell controller (blind)                                                                                                                                                                                        | false       | The column only renders inside `AppShell`                                                                 | reject                     |
| 19  | Extra slice fields not logged as spec changes (blind)                                                                                                                                                                                               | low         | Additive internals                                                                                        | logged in Spec Change Log  |

## Verification

**Commands:**

- `node scripts/native-cache-manager.cjs ensure node && npx vitest run src/renderer/src tests/unit` -- expected: pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
- `npm run build:electron && xvfb-run -a npx playwright test --project=electron tests/e2e/navigation tests/e2e/contacts tests/e2e/smoke` -- expected: pass (auto-updater `ERR_TUNNEL_CONNECTION_FAILED` console errors are environmental; re-run with `--last-failed`)
