# Input reconciliation — EXPERIENCE.md vs the Shell architecture spine

Reviewed 2026-10-03. Input read in full: `ux-designs/ux-PersonalFlow-2026-10-02/EXPERIENCE.md` (420 lines); `DESIGN.md` Colors › Implementation binding (lines 454–468) skimmed. Line numbers below are EXPERIENCE.md lines. Spine not edited.

**Verdict: NOT YET RECONCILED.** The one `[NOTE FOR ARCHITECTURE]` is fully answered and most quiet constraints are either covered or correctly left to the UX spine. But the spine contradicts the input in 9 places (2 of them change user-visible behaviour: AD-113 focus move, AD-107 text-entry guard on ⌘K / ⌘⇧A) and drops 9 items two builders could implement differently.

## 1. Contradictions (spine vs input)

| # | Spine | EXPERIENCE.md | Lines to change | Severity |
| - | ----- | ------------- | --------------- | -------- |
| C1 | AD-106: `expandOnHover` in localStorage (`personalflow:sidebarExpandOnHover`), no main-process setting | "persisted in the settings store (not localStorage) and mirrored into the slice" | **30** (State owner row, last sentence), **142** (`sidebar.expandOnHover` "Used by" cell), **283** (Expand on hover off row). Line 59 needs no change. `DESIGN.md` has no mention. | Known; resolve in EXPERIENCE.md |
| C2 | AD-113: after keyboard-triggered navigation or mode switch from the chrome, the shell moves focus to the slot's main landmark | "focus stays on the item and the latch holds … No route-change focus management is required by the shell" | **183** (state-machine row), **328** (`Enter`/`Space` row), **413** (Flow 3 step 4: "focus stays on the Settings item and the panel stays open"). Also affects **222** (view-mode toggle is a roving `radiogroup`; moving focus away on `←`/`→` breaks the pattern) and **412–416** (Flow 3 failure path assumes focus is still in the rail). | **High** — direct behavioural conflict; AD-113 would clear `focusLatch` and collapse the panel on every keyboard activation. One side must yield; AD-113 is only an `[ASSUMPTION]`, the input is `status: final`. |
| C3 | AD-107: every shell shortcut handler ignores events from a text-entry target | ⌘K and ⌘⇧A are "Global (existing)"; only ⌘B is "Global, except text editing" | **331**, **332** (if the spine wins) — otherwise narrow AD-107 to ⌘B | **High** — today `useCommandPalette` and `useAiChatShortcut` fire from inside inputs; AD-107 as written silently disables ⌘K while typing in a search field. |
| C4 | AD-107: handlers on `window`, bubble; "content-level handlers run first and call `preventDefault()`" | Graph `Esc` handler (`useGraphModeKeyboard`, also on `window`) "runs first"; sidebar then "calls `stopPropagation()`" | **182**, **329** | **High** — unenforceable as written: same-target listeners run in registration order, and the graph hook calls `preventDefault()` on every `Escape`, so sidebar `Esc` would never work in Graph mode. Needs a real rule (e.g. sidebar `Esc` on the `<aside>` element, or the graph hook only prevents when it closed something). |
| C5 | AD-104 transient fields: `hoverExpanded`, `focusLatch`, `viewportNarrow`; AD-109: content never subscribes to sidebar state, shell exposes nothing | Slice has `transitioning`; `data-sidebar-transitioning` on the `AppShell` root; "pages may pause their own enter animations while it is set" | **30**, **317** (or add `transitioning` to AD-104 and carve the exception into AD-109) | Medium |
| C6 | AD-102: shell-less routes take precedence over view mode; Graph content renders inside the routed shell | "Graph mode (any path while `viewMode === 'graph'`)"; "Graph mode bypasses the router for its content" | **85**, **27** (add the shell-less exception) | Medium — AD-102 flags it as `[ASSUMPTION]`, needs user confirmation |
| C7 | AD-104: `useSidebar` is deleted; AD-101: `AppLayout` and `GraphLayout` deleted, not wrapped | "`useSidebar` stops writing `"true"` below 768px"; "an `AppShell` wrapping both `AppLayout` and `GraphLayout` content" | **199**, **33** | Low — wording, but a builder reading line 199 keeps the hook |
| C8 | AD-102: "`viewMode` is read in exactly one place for layout" | Command pill "not rendered in Graph mode"; Settings item behaves differently in Graph mode; rail content swaps | **223**, **224**, **59** (no input change needed — AD-102 contradicts AD-103's own `ViewMode` registry and AD-112) | Medium — spine-internal; reword AD-102 to "one branch point for the content slot" |
| C9 | AD-111: "No other element in the **shell subtree** carries `aria-live` or `role="status"`" | "the only live region in the shell" (chrome) | **239**, **358** | Medium — the slot is inside the `AppShell` subtree; 38 non-test renderer files use `aria-live` / `role="status"` and `react-hot-toast` is a dependency. Scope AD-111 to the chrome. `components/activity/ActivitySection.tsx` (a shell part) has one today and must lose it. |

Minor wording mismatch, no behaviour change: line **230** names the wrapper `ui/shadcn/popover.tsx`; the spine says "a wrapper in `ui/`". Use the exact path in the spine.

## 2. Dropped — two builders could diverge

| # | Input requirement | Lines | What is missing in the spine |
| - | ----------------- | ----- | ---------------------------- |
| D1 | Hover-expand (pointer + hot-zone) suppressed on `/contacts/:id` below 1400px while the enhancement panel is open; `pinned` and focus-expand still work | 292, 306 | AD-105's guard list omits it. The controller needs route + panel-open state; no such store state exists today (no `enhancementPanel` identifier in the renderer). Name the store field and who sets it (content, via the store, per AD-103). |
| D2 | "Modal open" guard = `[role="dialog"][aria-modal="true"]` present | 187, 341, 360 | AD-105 names the guard but not the detection. `modalSlice` does not know about Radix dialogs or the ⌘K palette; a DOM query and a store flag give different answers. Also must not match the non-modal activity popover (`role="dialog"`, no `aria-modal`). |
| D3 | Status-region timing: 1s coalesce, clear to `""` after 3s, `aria-atomic`, region in the DOM before first content | 239, 250, 254–256 | AD-111 routes text through a store action but does not say who owns the two timers (store action, controller hook, or region component). AD-105 centralises sidebar timers only. |
| D4 | `window.__E2E__` suppresses the first-run hint; "the e2e fixture sets it" | 268, 284 | No `__E2E__` exists anywhere in the repo. The renderer is sandboxed with context isolation, and the slice reads preferences synchronously at init, so the flag must be injected before renderer scripts run. The mechanism (init script vs preload vs env) is undecided. |
| D5 | Width-based default when no key is stored (>1400 → `pinned`, else `rail`) | 197, 269, 374 | Not said whether the resolved default is written to storage at first run or recomputed every launch until the user toggles. Changes behaviour when the window is resized between launches, and changes what the migration "absent" row leaves behind. AD-106's "Zod validation with a default on failure" assumes a constant default. |
| D6 | `switchToGraph(currentPath)` captures the route; Classic restores it | 222 | AD-102 keeps the URL on the last Classic route while in Graph mode, which makes `lastClassicRoute` in `viewModeSlice` redundant. Keep both or delete one — not stated. |
| D7 | One `formatShortcut('B')` helper shared by kbd hints, tooltips and the pill chip; platform from `window.electron.platform`, never `navigator.platform` | 128, 218, 380 | Not in Consistency Conventions. Two helpers / two platform sources is the likely outcome. |
| D8 | One `TooltipProvider` hoisted to the shell (`delayDuration=300`) | 221 | Not in AD-101's mounted-once list. |
| D9 | `isTextEntryTarget()` "wraps the graph hook's existing `isEditableTarget`" and uses the selector `input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror` | 338 | Spine names the predicate and its home but not that the graph hook's private `isEditableTarget` (which only checks INPUT / TEXTAREA / `isContentEditable`) must be replaced by it. Otherwise two predicates survive. |

## 3. Covered by the spine

| Input requirement | Lines | Spine |
| ----------------- | ----- | ----- |
| `[NOTE FOR ARCHITECTURE]` one `AppShell` above the Classic/Graph switch, shared sidebar state, only the rail content slot swaps | 33 | AD-101, AD-102, AD-103 |
| New `navRailSlice`, not `sidebarSlice`; single source for Menu button, pin, ⌘B, hot-zone, popover hold, graph canvas | 30 | AD-104, Naming convention |
| `sidebarMode` in `localStorage["personalflow:sidebarMode"]`, one global value | 31, 191 | AD-106, Storage keys |
| Legacy key migration: once, in the slice initialiser, synchronous, before first paint, then delete | 191–197, 275 | AD-106 (mapping table stays in UX) |
| Effective-state formula computed once | 169 | AD-104 "one exported selector" (formula stays in UX) |
| 150ms / 300ms timers, focus latch, popover hold-open, `expandOnHover` off, narrow viewport | 175–189, 235, 299–306 | AD-105 intents + single controller |
| `<1024px` forced rail, preference kept in storage | 180, 189 | AD-104 `viewportNarrow`, state diagram |
| Settings toggle "Expand sidebar on hover" writes through the slice | 59, 142, 283 | AD-104, AD-106 (storage location: C1) |
| First-run hint key `personalflow:railHintSeen` | 268, 284 | Storage keys, Test environment |
| ⌘B predicate: `window`, bubble, `!defaultPrevented`, text-entry predicate in `hooks/ui/`, never an Electron accelerator | 335–342, 348 | AD-107 (modifier / CapsLock / modal clauses stay in UX; modal detection: D2) |
| Single always-mounted `role="status"` region in the sidebar footer, both modes | 239, 254 | AD-111, Capability map |
| Test hooks: stable ids, `data-state` on root, one-release aliases, default mode at the 1200px e2e window | 263–269 | Test hooks + Test environment conventions |
| `@radix-ui/react-popover`; hand-rolled `ui/Popover.tsx` not reused | 230 | Popovers convention, Stack |
| Graph canvas observes its own size, `sigma.resize()`, camera kept, no `resetView`, no dependence on a sibling's `transitionend` | 287, 318 | AD-109 |
| Graph load failure keeps chrome and toggle working | 286, 406 | AD-110 |
| Graph rail = same shell, same state, same key; brand mark not remounted | 212, 224, 285 | AD-101, AD-103 |
| Onboarding and OAuth callback outside the shell; Not Found and dev route inside | 67, 82–84 | AD-101, AD-102 |
| Active nav item derived from the path, never from a click | 209–210 | AD-112 |
| Windows/Linux native frame, no drag region | 218, 380 | Deferred row ("the shell assumes no drag region there") — thin; see D7 for platform detection |
| i18n keys, `_one` / `_other` plurals | 132–159 | Strings convention |
| Shell tokens bound to CSS custom properties across 4 palettes × light/dark | DESIGN.md 454–468 | AD-114 |
| No drag-resize; fixed widths | 346 | Deferred "User-resizable sidebar width" |

## 4. Correctly left to the UX spine (behaviour detail, not an invariant)

Nav groups, routes and badges (49–85); microcopy and the key table (100–161); per-component ARIA (`aria-pressed`, `aria-disabled` below 1024px, `aria-current`, `aria-haspopup`, roving tabindex, `visibility: hidden` pin) (203–224); activity-popover placement, focus and content (226–235); the announcement event table (241–250); state treatments — cold load, failed, offline, 99+, reduced motion, dark mode (273–293); focus-latch edge-trigger details (`focusin` / `relatedTarget` / `:focus-visible`) (178); push-transition mitigations 1, 2, 5 and the 180ms value (310–319); hit targets and contrast (350–366); breakpoints and thresholds 1024 / 1400 (370–382); macOS drag-region `no-drag` opt-outs and traffic-light clearance (218–220, 379); key flows (386–416); enhancement-panel `margin-right` → in-flow column rework (292, content-side implementation).

## 5. Recommended order

1. Decide C2 (AD-113 vs "focus stays on the item") and C3 (text-entry guard scope) — both change what the user experiences.
2. Fix C4 with an enforceable `Esc` rule; it also needs a change to `useGraphModeKeyboard`.
3. Apply C1 to EXPERIENCE.md lines 30, 142, 283.
4. Add D1, D2, D3, D4, D5 to the spine (one line each in AD-105 / AD-106 / AD-111 / Test environment).
5. Tidy C5–C9 and D6–D9.
