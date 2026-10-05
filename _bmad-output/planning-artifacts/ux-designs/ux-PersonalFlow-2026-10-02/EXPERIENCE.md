---
name: PersonalFLOW Shell
description: How the PersonalFLOW application shell behaves — left navbar rail with hover flyout and pin, top bar, command-palette pill, graph-mode sidebar parity, dark mode. Pairs with DESIGN.md (visual identity).
status: final
created: 2026-10-02
updated: 2026-10-04
sources:
  - docs/04-specification/design-system.md
  - _bmad-output/planning-artifacts/ux-design-specification.md
  - src/renderer/src/styles/globals.css
  - ./DESIGN.md
---

# PersonalFLOW Shell — Experience Spine

> Scope: application shell only (left navbar focus, top bar, command-palette pill placement, graph-mode parity, dark mode). AI chat panel content is out of scope this round; on the contact detail page only the LinkedIn enrichment column is in scope (decision 2026-10-04). Composition reference: [directions-left-navbar.html](./mockups/directions-left-navbar.html), Direction 3 — the spines win on any conflict with the mock (notably: the mock's flyout is an overlay and lists Merge History as a nav item; both are overridden by decision).
>
> How to read: every curly-brace token path (e.g. `{colors.sidebar-bg}`) resolves to the `DESIGN.md` frontmatter and is never restated here. Tag legend — an `ASSUMPTION` tag marks an overridable default chosen without a recorded decision; a `NOTE FOR ARCHITECTURE` / `NOTE FOR UX` tag marks an open item routed to that discipline; a "decision 2026-10-02" clause marks a point confirmed in `.memlog.md`. Ownership — Sidebar state machine owns sidebar behaviour; Shell status region owns every announcement; Interaction Primitives › Keyboard owns the `⌘B` predicate; Foundation › Architecture constraint owns the one-`AppShell` rule. Implementation contracts (store slices, selectors, listener order, persistence) are owned by `architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md`.
>
> Vocabulary: the **rail** is the 64px icon column, always present; the **flyout** is the 200px label panel beside it; the **expanded panel** is rail + flyout (264px), the sidebar's shape in `hover-expanded` and `pinned`; the three states are `rail`, `hover-expanded` and `pinned`; "hover-expand" is the verb; "the push transition" is the width motion. The right-hand chat panel is the "AI chat panel"; the top-bar control is always the "Menu button".

## Foundation

| Aspect        | Value                                                                                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form factor   | Desktop Electron, macOS primary (traffic-light offset in the top bar; Windows/Linux supported, see Responsive & Platform). No mobile, no touch-first.                                                   |
| UI system     | shadcn/ui on Radix primitives + Tailwind 4, lucide icons, react-router (Classic mode), zustand `uiStore` (State owner, below). Graph mode renders inside the routed shell's content slot; welcome, onboarding and the OAuth callback take precedence over a stored Graph mode (architecture spine AD-102). |
| Visual spine  | `DESIGN.md` names every colour, type, radius and spacing token used below. This document is the behaviour.                                                                                               |
| Shell layers  | Top bar (52px, full width) over a body row: sidebar · content · optional contextual drawer · optional AI chat panel. Mounted once — Architecture constraint, below. |
| State owner   | Sidebar mode lives in `uiStore`, in a **new** slice (`navRailSlice` — not the existing `sidebarSlice`, which owns the right-hand panels): persisted `sidebarMode: 'rail' \| 'pinned'` plus transient `hoverExpanded`, `focusLatch` and `transitioning`. The Menu button, pin, `⌘B`, hot-zone, the activity-popover hold (Components › activity-popover) and the graph canvas all read this one source. The `expandOnHover` preference (default on) is persisted in renderer `localStorage["personalflow:sidebarExpandOnHover"]` through the `uiStore` slice (not in the settings store). |
| Persistence   | `sidebarMode` is a local preference (`localStorage["personalflow:sidebarMode"]`), never synced, never per-route, and **one global value** — not per display size (decision 2026-10-02). Migration from the legacy key: Sidebar state machine › Persistence. |

**Architecture constraint — one `AppShell`.** The shell (top bar + sidebar frame + footer) must be mounted once above the Classic/Graph switch — a single `AppShell` layout route that replaces both `AppLayout` and `GraphLayout`, owning the one sidebar state; only the rail's content slot (classic nav groups vs the graph view-mode group) swaps. Today `AppRoutes.tsx` mounts `GraphLayout` above `<Routes>` and each layout (`GraphLayout` / `GraphSidebar` included) owns a local `useSidebar()`; this must change (`useSidebar` is deleted); otherwise "same width, same mark, not a pixel moved" across the mode switch cannot be delivered. `[NOTE FOR ARCHITECTURE]` — resolved by architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md (AD-101 to AD-103)

## Inspiration & Anti-patterns

- **Lifted from notis.ai (Electron):** the user's stated preference — a sidebar that is either *fixed* or *shown on hover*. Our pin control (`pinned`) is the "fixed" half; hover-expand (`hover-expanded`) is the "shown on hover" half (memlog: scope decision).
- **Lifted from Linear / Arc:** the always-anchored icon rail with a flyout that opens beside the icons you were already looking at; one mental model, "the rail is the nav, the flyout is its labels" (memlog: Direction 3 decision).
- **Adapted:** hover reveal **pushes** content rather than floating over it — the user chose push over overlay so the content never gets covered and the layout stays honest (memlog: push decision). Linear overlays; we do not.
- **Rejected — solid orange active pill:** the loudest element on screen, especially in dark mode; replaced by tinted row + 2px bar + bold label (memlog: active-style decision).
- **Rejected — overlay-only reveal (Direction 1 / 2 hidden state):** zero persistent wayfinding when nothing is pinned; the rail must always be there.
- **Rejected — Notion-style binary "pinned or gone":** same reason — losing the 64px rail loses the badges, the status dot and the offline dot.
- **Rejected — three-state cycle on one button (Direction 2):** one more state than users discover; the pin makes the second state explicit instead.

## Information Architecture

### Surfaces and nav groups

| Group       | Item            | Route / action                                   | Badge | Notes                                                                                                   |
| ----------- | --------------- | ------------------------------------------------ | ----- | ------------------------------------------------------------------------------------------------------- |
| VIEWS       | Dashboard       | `/dashboard` (also `/`)                          | —     | New nav item (route exists today, no item).                                                             |
| VIEWS       | Contacts        | `/contacts`                                      | —     | Active for `/contacts/:id` too (prefix match).                                                          |
| VIEWS       | Companies       | `/companies`                                     | —     | Active for `/companies/:id`.                                                                            |
| VIEWS       | Network         | switches view mode to **Graph** (`switchToGraph`) | —    | Never `aria-current` (nav-item-active owns the Graph-mode rule). Decision (2026-10-02): same action as the top-bar toggle; the `/network` page route is **not** the target. |
| SMART LISTS | Duplicates      | `/duplicates`                                    | count | Badge = pending duplicate groups; dot on rail.                                                          |
| SMART LISTS | AI Suggestions  | `/suggestions`                                   | —     | `[ASSUMPTION]` no badge this round (count source not wired).                                            |
| SMART LISTS | Re-check Queue  | `/recheck-queue`                                 | —     | **No badge** until a pending-count source exists (decision 2026-10-02); when wired, same dot/number rules as Duplicates. |
| LIBRARY     | Bookmarks       | `/bookmarks`                                     | —     | Active for `/bookmarks/:id`. New group label `sidebar.sectionLibrary`.                                  |
| footer      | Settings        | `/settings`                                      | —     | In Graph mode: `navigateClassic('/settings')` (architecture spine AD-116). The Settings surface gains the "Expand sidebar on hover" toggle (`sidebar.expandOnHover`, default on) — decision 2026-10-02. |
| footer      | Activity (status row) | opens `activity-popover` (no route)        | —     | Not a nav item; a status button. See Component Patterns.                                                |

### Every route in `AppRoutes.tsx`

| Route                                                        | Surface / reached from                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `/`, `/dashboard`                                            | Dashboard (VIEWS)                                                                        |
| `/welcome`, `/onboarding/gmail`, `/onboarding/linkedin`, `/onboarding/manual`, `/onboarding/complete` | No nav — onboarding, rendered outside the shell.                |
| `/contacts`                                                  | Contacts (VIEWS)                                                                         |
| `/contacts/:id`                                              | No nav — reached from Contacts list, search, graph; Contacts stays `aria-current`.       |
| `/import-contacts`                                           | No nav — reached from Contacts page actions / onboarding `[ASSUMPTION]`.                 |
| `/companies`, `/companies/:id`                               | Companies (VIEWS); detail reached from Companies list.                                   |
| `/organizations`                                             | Redirect → `/companies`. No nav.                                                         |
| `/reports`                                                   | Redirect → `/network`. No nav.                                                           |
| `/network`                                                   | Network page — reached only via the `/reports` redirect; not a nav target (Network item = Graph mode, decision). |
| `/duplicates`                                                | Duplicates (SMART LISTS)                                                                 |
| `/duplicates?tab=history`                                    | Merge History — no nav, reached from the Duplicates page tab (memlog decision).          |
| `/merge-history`, `/batch-review/:batchId`                   | Redirects → Duplicates. No nav.                                                          |
| `/recheck-queue`                                             | Re-check Queue (SMART LISTS)                                                             |
| `/suggestions`                                               | AI Suggestions (SMART LISTS)                                                             |
| `/bookmarks`, `/bookmarks/:id`                               | Bookmarks (LIBRARY); detail reached from Bookmarks list.                                 |
| `/settings`                                                  | Settings (footer)                                                                        |
| `/oauth/callback`                                            | No nav — system callback, rendered outside the shell.                                    |
| `/dev/error-boundary-test`                                   | No nav — development only, inside the shell, no item active.                             |
| `*`                                                          | Not Found inside the shell; no item active.                                              |
| Graph mode (any shell route while `viewMode === 'graph'`)    | Graph content under the same shell — the rail's content slot shows the graph view-mode group; no nav item is `aria-current` (nav-item-active); the footer is unchanged (graph-rail). |

### Closure table — need → surface → journey

| Need                                         | Surface                     | Journey                                             |
| -------------------------------------------- | --------------------------- | --------------------------------------------------- |
| "I have duplicates to clean"                 | Duplicates (badge/dot)      | Flow 1 — Nadia                                      |
| "Show me my network"                         | Network → Graph mode        | Flow 2 — Marc                                       |
| "Change a setting without a mouse"           | Settings via keyboard       | Flow 3 — Sophie                                     |
| "What is running in the background?"         | Status row → activity popover | Flow 1 step 3; State Patterns › Activity          |
| "Am I offline?"                              | Offline row / rail dot      | Failure path — Flow 1                               |
| "Find or create anything"                    | Top-bar command pill / ⌘K   | Flow 1 step 2 (alternate)                           |
| "Keep labels visible all day"                | Pin control / ⌘B            | Flow 2                                              |
| "What did I merge last week?"                | Duplicates › History tab    | Reached from Duplicates, not from nav               |

## Voice and Tone

Microcopy only; brand voice lives in `DESIGN.md`. Labels are nouns; tooltips are the label plus, when one exists, the shortcut. Status text counts and reports; it never cheers.

| Do                                        | Don't                                        |
| ----------------------------------------- | -------------------------------------------- |
| "Duplicates · 3 pending"                  | "You have 3 duplicates waiting for you!"     |
| "2 running · 41%"                         | "Working hard on 2 tasks…"                   |
| "No background activity"                  | "All caught up 🎉"                           |
| "Offline — changes are saved on this device" | "Network error"                           |
| "Pin sidebar" / "Unpin sidebar" (pin **and** Menu button — one name per state) | "Lock navigation panel open", "Toggle sidebar" |
| "View all activity" / "Work Relationships" / "Tag Linked" — key values verbatim | Re-casing or shortening an existing key's value in the UI |
| "Window too narrow to pin"                | "Pinning disabled"                           |
| "Hover the rail for labels · Pin with ⌘B" | "Tip: did you know you can hover…?"          |
| Section labels: VIEWS · SMART LISTS · LIBRARY | "My stuff", "Tools", "Other"              |

### Existing i18n keys kept as-is

By namespace:

- `navigation` — `navigation.dashboard|contacts|companies|network|duplicates|suggestions|recheckQueue|bookmarks|settings`, `navigation.badge.pending`, `navigation.badge.pendingDuplicates` (its dead `_plural` variant: see the plural rule under New keys needed).
- `sidebar` — `sidebar.sectionViews`, `sidebar.sectionSmartLists`.
- `accessibility` — `accessibility.openCommandPalette`, `accessibility.searchOrCreate`, `accessibility.toggleTheme`, `accessibility.notifications`, `accessibility.toggleAiAssistant`. `accessibility.toggleSidebar` ("Toggle sidebar") is **dropped from the shell**: the Menu button takes the pin's names (`sidebar.pin` / `sidebar.unpin`) so one state has one name on both controls.
- `viewMode` — `viewMode.*`.
- `offline` — `offline.indicator`.
- `activity` — `activity.title` ("Activity" — also the popover's dialog name), `activity.activeCount`, `activity.viewAll` ("View all activity" — used verbatim as the popover footer link).
- `graphMode.sidebar` — `graphMode.sidebar.workRelationships|tagLinked` ("Work Relationships" / "Tag Linked" — title case, used verbatim as the graph rail labels), `graphMode.sidebar.workRelationshipsDesc|tagLinkedDesc`, `graphMode.sidebar.networkStats|nodes|links|viewMode`.

Keyboard glyphs are never translated: kbd hints and the `{{shortcut}}` interpolation come from one `formatShortcut('B')` helper (⌘B on macOS, Ctrl+B elsewhere), shared with the pill's kbd chip.

### New keys needed

| Key                                   | en                                   | fr                                         | Used by                                   |
| ------------------------------------- | ------------------------------------ | ------------------------------------------ | ----------------------------------------- |
| `sidebar.sectionLibrary`              | Library                              | Bibliothèque                               | LIBRARY section label                     |
| `sidebar.pin`                         | Pin sidebar                          | Épingler la barre latérale                 | pin **and** Menu button: tooltip + accessible name (unpressed) |
| `sidebar.unpin`                       | Unpin sidebar                        | Détacher la barre latérale                 | pin **and** Menu button: tooltip + accessible name (pressed) |
| `sidebar.pinTooNarrow`                | Window too narrow to pin             | Fenêtre trop étroite pour épingler         | pin / Menu button name + tooltip when width < 1024px; status-region announcement on a `⌘B` no-op |
| `sidebar.firstRunHint`                | Hover the rail for labels · Pin with {{shortcut}} | Survolez la barre pour les libellés · Épinglez avec {{shortcut}} | one-time rail hint, first launch after upgrade; `{{shortcut}}` = `formatShortcut('B')` |
| `sidebar.navLandmark`                 | Main navigation                      | Navigation principale                      | `<nav aria-label>` (classic and graph rails) |
| `sidebar.pinned`                      | Sidebar pinned                       | Barre latérale épinglée                    | status-region announcement on pin (`⌘B`, Menu button, pin control) |
| `sidebar.unpinned`                    | Sidebar unpinned                     | Barre latérale détachée                    | status-region announcement on unpin       |
| `sidebar.expandOnHover`               | Expand sidebar on hover              | Déployer la barre latérale au survol       | Settings toggle label (default on; persisted in `localStorage["personalflow:sidebarExpandOnHover"]` via the `uiStore` slice) |
| `activity.statusRunning_one`          | {{count}} running                    | {{count}} en cours                         | status row strong text + status-region announcement |
| `activity.statusRunning_other`        | {{count}} running                    | {{count}} en cours                         | status row strong text + status-region announcement |
| `activity.statusFailed_one`           | {{count}} failed                     | {{count}} en échec                         | status row strong text (priority over running) + status-region announcement |
| `activity.statusFailed_other`         | {{count}} failed                     | {{count}} en échec                         | same                                      |
| `activity.statusPercent`              | {{percent}}%                         | {{percent}} %                              | status row right text (visible only, never announced) |
| `activity.statusEmpty`                | No background activity               | Aucune activité en arrière-plan            | status row empty state + status-region announcement on last completion |
| `activity.statusAria`                 | {{count}} background tasks running, {{percent}} percent complete | {{count}} tâches en arrière-plan, {{percent}} pour cent | status row button `aria-label` (read on focus, not live) |
| `offline.rowAria`                     | Offline — changes are saved on this device | Hors ligne — les modifications sont enregistrées sur cet appareil | status-region announcement on going offline |
| `offline.backOnline`                  | Back online                          | De nouveau en ligne                        | status-region announcement on recovery    |
| `navigation.itemWithCount`            | {{label}}, {{count}} pending         | {{label}}, {{count}} en attente            | badged item accessible name (never concatenated fragments); `_one`/`_other` variants defined |
| `navigation.badge.pendingRecheck_one` | {{count}} pending re-check           | {{count}} revérification en attente        | Re-check badge — reserved, not wired this round |
| `navigation.badge.pendingRecheck_other` | {{count}} pending re-checks        | {{count}} revérifications en attente       | Re-check badge — reserved, not wired this round |
| `graphMode.sidebar.viewModeGroup`     | Graph view mode                      | Mode d'affichage du graphe                 | radiogroup aria-label on graph rail       |
| `graph.loadError`                     | The graph could not be loaded.       | Le graphe n'a pas pu être chargé.          | inline error in the graph content slot (Flow 2 failure path) |
| `graph.backToClassic`                 | Back to Classic                      | Revenir au mode classique                  | inline error action (Flow 2 failure path) |

Plural rule: keys use the i18next v26 `_one` / `_other` suffixes (no `compatibilityJSON: 'v3'`); `_plural` is a dead format in this app and is never selected — the dead `navigation.badge.pendingDuplicates_plural` is migrated to `_one`/`_other` in the same change. `tests/unit/architecture/locale-parity.test.ts` requires every en key to exist in fr.

**Notes for other consumers.** `sidebar.aboutPersonalCRM` ("About PersonalCRM") violates branding and is out of scope here; rename it to "About PersonalFLOW" when next touched `[NOTE FOR UX]`.

## Component Patterns

Behavioural. Visual specs live in `DESIGN.md › Components`.

### Sidebar state machine

Effective state = `pinned` if the preference is pinned and width ≥ 1024; else `hover-expanded` if `hoverExpanded || focusLatch`; else `rail`.

States: `rail` ⇄ `hover-expanded` ⇄ `pinned`. The rail is in-flow in all three; `hover-expanded` and `pinned` both push content to `{spacing.pinned-width}`; only `hover-expanded` carries elevation. Two transient flags live beside the persisted preference: `hoverExpanded` (pointer-driven) and `focusLatch` (keyboard-driven, edge-triggered — see rows below). Visual reference: [key-screen-app-shell.html](./mockups/key-screen-app-shell.html) (frames listed in `DESIGN.md › Layout & Spacing`).

| From             | Trigger                                                                                   | To               | Notes                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------- |
| rail             | pointer enters the rail and rests **150ms** (hover intent) — `expandOnHover` on          | hover-expanded   | A pointer merely crossing the rail on its way to the traffic lights does not open the flyout.                   |
| rail             | pointer rest · hot-zone · keyboard focus entry while `expandOnHover` is **off**            | rail (no-op)     | Nothing expands automatically; labels are reached only by pin / Menu button / `⌘B` (which still work). The first-run hint is not shown. |
| rail             | pointer rests 150ms in the **left-edge hot-zone** (`{spacing.edge-hotzone}`) — `expandOnHover` on | hover-expanded   | Same timer; the hot-zone is an extension of the rail, not a separate control.                           |
| rail             | **keyboard** focus **enters** the sidebar from outside (edge-triggered: `focusin` whose `relatedTarget` is outside the `<aside>` and whose target matches `:focus-visible`) — `expandOnHover` on | hover-expanded   | Immediate — no delay for keyboard users. Sets `focusLatch`. A pointer click that focuses an item does **not** set the latch (not `:focus-visible`), and focus returning from the activity popover on close does not count as entering from outside — so pointer users still get collapse-on-leave. Focus moves *within* the sidebar never re-trigger this transition; the latch is cleared only when focus leaves the sidebar (`focusout` to an outside target) or by `Esc`. |
| rail             | Menu button (top bar) · `⌘B` / `Ctrl+B` (decision 2026-10-02)                             | pinned           | The Menu button and the shortcut toggle the **pin**, not `hover-expanded`; announced by the Shell status region. `⌘B` precedence: the ⌘B predicate (Interaction Primitives › Keyboard). Other global chords (⌘K, ⌘⇧A, ⌘Z) do not conflict. |
| rail (< 1024px)  | Menu button · pin · `⌘B`                                                                  | rail (no-op)     | **Owner of the below-1024px rule.** Pin is unavailable below 1024px: the pin and Menu button are `aria-disabled` (still focusable), activation is a no-op, and their accessible name + tooltip read `sidebar.pinTooNarrow` ("Window too narrow to pin"); `⌘B` is a visual no-op announced once by the Shell status region. The `pinned` preference is kept in storage but not applied. |
| hover-expanded   | pointer leaves rail + flyout for **300ms** AND `focusLatch` is clear AND the activity popover is closed | rail  | Timer resets on re-entry. The focus latch (keyboard user) holds the panel open; so does an open popover.  |
| hover-expanded   | `Esc` while focus is inside the sidebar and no popover/modal is open                      | rail             | Clears `focusLatch` and collapses **even though focus stays inside**, on the same item (now icon-only; it keeps its `aria-label`, no tooltip). The next focus move within the sidebar (`↑`/`↓`/`Home`/`End`/`Tab` to the status row) does **not** re-expand; the latch is re-armed only when focus leaves the sidebar and re-enters. In Graph mode the global graph `Esc` handler runs first (Interaction Primitives › Keyboard › `Esc`). |
| hover-expanded   | nav item activated with the **keyboard** (`Enter` / `Space`)                              | hover-expanded   | The destination mounts; focus stays on the item and the latch holds, so the panel stays expanded until focus leaves the sidebar or `Esc` is pressed. No route-change focus management is required by the shell. |
| hover-expanded   | nav item activated with the **pointer** (click)                                           | hover-expanded   | The destination mounts under the open panel; the panel collapses on pointer-leave after the usual 300ms. No special "collapse on activation" rule. |
| hover-expanded   | pin control · Menu button · `⌘B`                                                          | pinned           | Shadow and right radius removed in place; no width change (already 264). Announced (Shell status region). |
| hover-expanded   | window width crosses 1024 either way                                                      | hover-expanded   | Unaffected by the crossing; the pin / Menu button flip between enabled and `aria-disabled` immediately.  |
| any              | a modal opens (`selectModalOpen`: Radix `Dialog`, ⌘K palette)                             | unchanged        | Hover intent, the hot-zone, focus-expand and `⌘B` are suppressed while it is open (pointer events are behind the overlay anyway); the current state is frozen, a pending hover-open timer is cancelled. `Esc` belongs to the dialog. |
| pinned           | pin control · Menu button · `⌘B`                                                          | hover-expanded if pointer or focus is inside, else rail | Unpin never snaps the panel shut under the pointer. Announced (Shell status region). |
| pinned           | window width drops below 1024                                                             | rail (forced)    | Preference stays `pinned` in storage; re-applied when width ≥ 1024.                                      |

Persistence: `localStorage["personalflow:sidebarMode"] ∈ {"rail","pinned"}` (the `sidebarMode` field of the new `uiStore` `navRailSlice`) replaces `personalflow:sidebarCollapsed` — one global value, not keyed by display size (decision 2026-10-02). `hoverExpanded` and `focusLatch` are never persisted. Migration runs once in the slice initializer, synchronously before first paint, then deletes the legacy key:

| Legacy `personalflow:sidebarCollapsed`                        | New `sidebarMode`                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `"true"` (including values written by the old < 768px resize handler) | `rail`                                                                             |
| `"false"`                                                     | `pinned`                                                                                   |
| absent                                                        | width-based default: `window.innerWidth` on mount > 1400 → `pinned`, else `rail` (Responsive & Platform) |

The legacy `useSidebar` hook (deleted) no longer writes `"true"` below 768px; the < 1024px forced-rail rule replaces that writer entirely.

### Components

| Component            | Use                           | Behavioural rules                                                                                                                                                                                                                                                                                     |
| -------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sidebar-rail         | Always, both layouts          | `<nav aria-label="Main navigation">` inside the sidebar `<aside>`. 64px, never resizes. Each item carries an `aria-label` (label, or `navigation.itemWithCount` when badged); no per-item tooltip (Components › tooltip owns the rule). Badge counts collapse to a dot (`DESIGN.md › nav-badge`); the dot has no label of its own. Root and item test ids: Test hooks below. |
| sidebar-flyout       | hover-expanded, pinned        | Reveals labels, section headings, badges with numbers, status-row text, offline text, Settings label and the pin. Content is the same DOM as the rail (labels toggle visibility), so focus never moves when the panel opens or closes.                                                                   |
| sidebar-pinned       | pinned                        | Same DOM as the flyout, persistent. Never auto-collapses on navigation, pointer leave or `Esc`; this state exits only via the pin, the Menu button, `⌘B`, or a window narrower than 1024px. Content stays pushed while the AI chat panel or drawer is open. |
| sidebar-pin          | Flyout header                 | `<button aria-pressed>`; accessible name = tooltip = "Pin sidebar" / "Unpin sidebar" (`sidebar.pin` / `sidebar.unpin`) + kbd hint via `formatShortcut('B')`. Click toggles `pinned`. On the rail it is `visibility: hidden` (never removed — the tab order is stable); once the sidebar is expanded it is a tab stop reachable with `Tab` from the Menu button, or `Shift+Tab` from the nav. Below 1024px: Sidebar state machine › rail (< 1024px). |
| nav-item             | All groups                    | `Link` (router) or `button` (Network → graph). `aria-current="page"` on the active item (segment-aware match: `path === p \|\| path.startsWith(p + '/')`; Dashboard matches `/` exactly; Network is never current). Arrow Up/Down move between items across groups; Home/End jump; Enter/Space activate. `aria-label` always; no tooltip (Components › tooltip). |
| nav-item-active      | Exactly one item (or none)    | Derived from the current path (segment-aware match), never set by a click. Clicking the active item re-navigates to the surface root (e.g. from `/contacts/:id` back to `/contacts`). **Owner of the Graph-mode rule:** on Not Found / dev routes and in Graph mode no item is `aria-current` — the top-bar `view-mode-toggle`'s `aria-checked` Graph segment is the location indicator. |
| nav-badge            | Duplicates, Re-check Queue    | Hidden at 0; `99+` above 99; count is part of the parent item's accessible name via `navigation.itemWithCount` ("Duplicates, 3 pending"). Updates in real time via the existing count hook; no animation on change. Rail dot colour `{colors.badge-dot}` (dark `#F87171`, decision 2026-10-02). |
| brand-mark           | Rail top                      | Non-interactive (`role="img"`, name "PersonalFLOW"); not in the tab order; no tooltip. Lives in the shared `AppShell` sidebar frame (Foundation › Architecture constraint), so a Classic ⇄ Graph switch does not re-mount it. |
| brand-lockup         | Flyout header                 | Wordmark is decorative (`aria-hidden` spans — including the orange "FLOW", which is exempt from contrast as a logotype — inside a `role="img"` wrapper named "PersonalFLOW"); the header row's only control is the pin. Not a link to Dashboard `[ASSUMPTION]`. |
| nav-section-label    | VIEWS, SMART LISTS, LIBRARY   | Non-interactive. The label element stays in the DOM in every state (`sr-only` on the rail) and the group `<ul>` always references it with `aria-labelledby`, so a screen reader hears "Views, list, 4 items" whatever the visual state; only the decorative rail divider is `aria-hidden`. |
| activity-status-row  | Footer, above offline/Settings | A **plain** `<button aria-haspopup="dialog" aria-expanded>` with `aria-label` = `activity.statusAria` (read on focus; the button is **not** a live region); opens `activity-popover` (decision 2026-10-02; the former in-sidebar card is removed). "Running" = items with `status === 'running'`; percent = mean of their `progressPercent`. **Failed** (any item `status === 'failed'`) takes priority in the row text ("1 failed", red dot) and keeps the row interactive so Retry / Dismiss / View stay reachable in the popover. Empty → non-interactive text, hidden on the rail. Announcements: Shell status region. |
| activity-popover     | Anchored to the status row    | `role="dialog"` named `activity.title`; rules split by aspect in the activity-popover table below this one. |
| offline-row          | Footer, when offline          | Purely visual (`aria-hidden`): mounts when `isOnline === false`, unmounts when back online; rail shows the amber dot (no tooltip — the dot is not focusable). The announcement comes from the always-mounted status region (Shell status region), never from a region mounted at the moment it changes. |
| topbar               | Always                        | Drag region on macOS only (`WebkitAppRegion: drag`; interactive zones opt out with `no-drag`); on Windows/Linux the app uses the native frame, so there is no drag region and no window controls in the bar. Left: `topbar-menu-button` (row below). Centre cluster: `command-pill` (both modes) · `view-mode-toggle`. Right cluster order: theme · notifications · AI chat panel toggle (⌘⇧A). Platform detected via `window.electron.platform`, not `navigator.platform`. |
| topbar-menu-button   | Top bar, left                 | `<button aria-pressed>` mirroring `pinned`; accessible name = tooltip = "Pin sidebar" / "Unpin sidebar" (`sidebar.pin` / `sidebar.unpin`, toggling with state) + kbd hint `formatShortcut('B')`; `data-testid="sidebar-toggle-btn"` (kept). Click toggles the pin exactly like the pin control and `⌘B`; hovering it never hover-expands. Below 1024px: Sidebar state machine › rail (< 1024px). `WebkitAppRegion: no-drag`. |
| topbar-icon-button   | Top bar right cluster         | Ghost icon buttons (theme menu, notifications, AI chat panel toggle). Each: `aria-label` + Radix tooltip below (300ms); the AI chat panel toggle exposes `aria-pressed` while the AI chat panel is open and receives focus back when the panel closes. `WebkitAppRegion: no-drag`.                                                     |
| tooltip              | Pin, Menu button, top-bar icon buttons, first-run hint, graph view-mode descriptions (expanded panel only) | Radix Tooltip (`variant="inverted"`) inside one `TooltipProvider` hoisted to the shell (`delayDuration=300`); opens on hover (300ms) and on focus (0ms); closes on blur, pointer leave or `Esc`; never on click. Content = accessible name (+ kbd hint when a shortcut exists); when the content equals the name the content span is `aria-hidden` so it is not read twice. **Owner of the no-rail-tooltip rule — never names a rail nav item** (the live per-item tooltips are removed: hover (150ms) and focus reveal the real label before any tooltip could open, so rail nav items carry `aria-label` only); the graph view-mode tooltip is a description, shown only while the panel is expanded. |
| view-mode-toggle     | Top bar centre                | `radiogroup` per the WAI-ARIA pattern (`aria-checked` on segments, roving tabindex); Left/Right arrows switch; switching to Graph calls `switchToGraph()`, and the URL keeps the Classic location; switching to Classic calls `navigateClassic()` and stays on that URL (architecture spine AD-116). In Graph mode the checked Graph segment is the location indicator (nav-item-active). Sidebar mode is shared across the switch (Foundation › Architecture constraint). |
| command-pill         | Top bar, left of view-mode toggle | Button (`no-drag`, see topbar), max-width `{spacing.pill-max-width}`; opens the command palette (same as ⌘K). Moved into the top bar by decision (2026-10-02) — the content-column trigger is removed. Shows the platform-correct kbd chip. Rendered in Classic and Graph mode (decision 2026-10-03). |
| graph-rail           | Graph content slot            | Same shell, same state machine, same storage key — it is the rail's content slot inside the one `AppShell` (Foundation › Architecture constraint), not a second sidebar. Rail content: a `radiogroup` (`aria-label` = `graphMode.sidebar.viewModeGroup`) of two items "Work Relationships" · "Tag Linked" (key values verbatim; `aria-checked`; ↑/↓ select **within the group only** — selection follows focus; Tab leaves the group), **no Network item and no classic nav groups**, no `aria-current` anywhere (nav-item-active). The footer is the **same footer** (activity status row, offline row, Settings — Settings = `navigateClassic('/settings')`); the Duplicates badge/dot is not shown (no Duplicates item). The view-mode descriptions (`graphMode.sidebar.workRelationshipsDesc` / `tagLinkedDesc`) are screen-reader only: `sr-only` text referenced by each radio's `aria-describedby`, plus a tooltip to the right of the row while the panel is pinned or hover-expanded (decision 2026-10-02); rows stay 36px. Flyout adds the Network-stats tiles. The existing `title=` attributes are removed (rail items carry `aria-label`; no tooltip — Components › tooltip). `graph-sidebar-*` test ids are preserved. |

**activity-popover** (anchored to the status row):

| Aspect         | Rule                                                                                                                                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Implementation | `@radix-ui/react-popover` (`role="dialog"`, `aria-label` = `activity.title`), to be added as `ui/shadcn/popover.tsx`. The existing hand-rolled `ui/Popover.tsx` provides no role, no focus-in/return and no `side="right"` and must not be reused.                                         |
| Placement      | `side="right"`, `align="end"`: to the right of the status row when the sidebar is `pinned` or `hover-expanded`, to the right of the rail in `rail`; never upward. Reference: [extras-activity-popover-first-run-winlinux.html](./mockups/extras-activity-popover-first-run-winlinux.html) (its upward placement is superseded). |
| Open / close   | Opens on click / `Enter` / `Space` on the row. Closes on `Esc`, outside click, or the row again.                                                                                                                                                                                           |
| Focus          | On open: to the first focusable control in the first card (Retry / Dismiss / View / Cancel); if there is none, to the dialog element (`tabindex="-1"`). On close: focus returns to the row.                                                                                                |
| Content        | Up to five activity cards, newest first; failed and completed cards keep their Retry / Dismiss / View actions inside the popover — they are never lost. Footer: a "View all activity" link (`activity.viewAll`). `[ASSUMPTION]` "View all" expands the same popover to the full scrollable list (no route). |
| Hold-open      | While open it holds `hover-expanded` open like the focus latch does; closing restarts the 300ms leave timer.                                                                                                                                                                              |

### Shell status region

One always-mounted, visually-hidden (`sr-only`) `<div role="status" aria-live="polite" aria-atomic="true">` lives inside the sidebar footer, in both Classic and Graph mode. It is the **only** live region in the shell: the status row button, the offline row and the tooltips are not live. It carries activity count transitions, connectivity changes and pin-state changes — never percent ticks, never hover/focus transitions, never badge counts. Announcements and when they fire:

| Event                                                              | Text set in the region                                   | Fires                                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Number of items with `status === 'running'` changes (0→1, 1→2, 2→1…) | `activity.statusRunning_one/_other` ("2 running")        | Once per count change; a percent change alone never fires.                            |
| Last running item completes with nothing failed                     | `activity.statusEmpty` ("No background activity")        | Once, when the running count reaches 0 (independent of the status row's 5s empty delay). |
| An item transitions to `status === 'failed'`                        | `activity.statusFailed_one/_other` ("1 failed")          | Once per new failure; a failure announces even while others are still running.        |
| `isOnline` becomes `false`                                          | `offline.rowAria` ("Offline — changes are saved on this device") | Once on going offline.                                                        |
| `isOnline` becomes `true` again                                     | `offline.backOnline` ("Back online")                     | Once on recovery.                                                                     |
| Sidebar becomes pinned (pin control, Menu button or `⌘B`)           | `sidebar.pinned` ("Sidebar pinned")                      | Once per pin (decision 2026-10-02); hover/focus expansion is never announced.          |
| Sidebar becomes unpinned                                            | `sidebar.unpinned` ("Sidebar unpinned")                  | Once per unpin.                                                                       |
| `⌘B` pressed below 1024px (pin unavailable)                         | `sidebar.pinTooNarrow` ("Window too narrow to pin")      | Once per press (coalesced within 1s); the pin and Menu button carry the same name for assistive technology. |

Rules:

- The region is in the DOM before any of these can happen (never mounted with its content already present).
- Changes within 1s coalesce into the latest text.
- The text is cleared to `""` 3s after each announcement so an identical later message ("1 running" again) still announces.
- Percent lives only in the button's visible text and `aria-label`.

### Test hooks

| Hook                                                                               | Rule                                                                                                                                                        |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sidebar-toggle-btn`, `view-mode-toggle`, `view-mode-classic`, `view-mode-graph`, `topbar-*` | **Keep** unchanged (Menu button, segmented control, top-bar buttons).                                                                              |
| `sidebar` (root, with `data-state="rail\|hover-expanded\|pinned"`), `sidebar-nav-link-<route>` (e.g. `sidebar-nav-link-contacts`, `sidebar-nav-link-network`), `sidebar-pin`, `sidebar-activity-status`, `activity-popover` | **New** stable, state-independent ids — same element in every state (same DOM). |
| `sidebar-collapsed`, `sidebar-expanded`, `sidebar-{collapsed\|expanded}-content-nav-link-*` | **Alias** for one release: the root additionally exposes the old id matching its current state, and each nav link additionally exposes the old state-prefixed id; e2e page objects (`SidebarPage`, `BasePage`) migrate to the new ids within the release, then the aliases are removed. |
| `content-command-palette-trigger` → `topbar-command-pill`                          | **Renamed**; the old id is kept as an alias for one release.                                                                                                |
| `graph-sidebar-*` (`graph-sidebar-viewmode-*`, `graph-sidebar-stat-*`, …)          | **Preserved** on the graph rail's content slot.                                                                                                             |
| First-run hint                                                                     | Suppressed when `localStorage["personalflow:railHintSeen"]` is set **or** `window.__E2E__` is `true` (the e2e fixture sets it), so it never appears in e2e sessions. |
| Default mode                                                                       | With no stored key at the 1200px e2e window the resolved mode is **`rail`** (1024–1400 → rail). e2e page objects must not assume an expanded sidebar; fixtures that need labels set `personalflow:sidebarMode = "pinned"` explicitly. |

## State Patterns

| State                     | Surface / component           | Treatment                                                                                                                                                                                                                   |
| ------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cold load                 | Sidebar                       | Mode read synchronously from storage before first paint (no rail→pinned flash). Badge counts arrive async: no badge until the count resolves; never a skeleton on the rail.                                                   |
| Cold load                 | Status row                    | Hidden until the first activity fetch completes (`selectActivityLoaded`, architecture AD-118); then empty text or running row. No flash of "No background activity" before data.                                                                                                  |
| Empty activity            | Status row                    | "No background activity" (`activity.statusEmpty`), non-interactive, hidden on the rail.                                                                                                                                      |
| Running activity          | Status row                    | "N running · NN%" + bar; rail shows the blue dot. Click → `activity-popover`. On completion of the last task the row returns to empty once the popover has been opened since that completion, or after 5s `[ASSUMPTION]`. Announcement: Shell status region (fires when the count reaches 0, independent of this delay). |
| Failed activity           | Status row                    | "1 failed" (priority over "N running") with a `{colors.badge-dot}` dot on the row and on the rail; the row stays interactive and the popover keeps the failed card's Retry / Dismiss / View until the user acts. Announcement: Shell status region. |
| Offline                   | Offline row                   | Row appears above Settings (visual, `aria-hidden`); rail shows the amber dot; announcements: Shell status region. Nothing in the nav is disabled — all surfaces are local-first. |
| 99+ badge                 | nav-badge                     | Renders `99+`; accessible name says the real count. Rail dot unchanged.                                                                                                                                                     |
| Narrow window (< 1024px)  | Sidebar                       | Forced `rail`; hover-expand still works and still **pushes** — no overlay fallback (decision 2026-10-02). Pin, Menu button and `⌘B` behaviour: Sidebar state machine › rail (< 1024px). |
| Expand on hover off       | Sidebar                       | Settings › "Expand sidebar on hover" off (`sidebar.expandOnHover`, persisted in `localStorage["personalflow:sidebarExpandOnHover"]` via the `uiStore` slice): pointer hover, the hot-zone and keyboard focus entry never expand the rail; the sidebar is `rail` or `pinned` only, toggled by pin / Menu button / `⌘B`. The first-run hint is suppressed. This is the non-hover path for magnifier and tremor users. |
| First run after upgrade   | Rail                          | One-time hint (shell tooltip variant) anchored to the rail's first item: `sidebar.firstRunHint` ("Hover the rail for labels · Pin with ⌘B"). Shown once per install, on the first launch of the new shell, and only when the resolved mode is `rail` and `expandOnHover` is on (a migrated or defaulted `pinned` already shows labels); dismissed by the first hover-expand, pin, `Esc`, or after 8s; never shown again (`localStorage["personalflow:railHintSeen"]`). Suppressed when that key is set or `window.__E2E__` is true (Test hooks). Reference: [extras-activity-popover-first-run-winlinux.html](./mockups/extras-activity-popover-first-run-winlinux.html). |
| Graph mode                | Sidebar                       | The rail's content slot shows the graph view-mode group; the frame, footer, width and mode are untouched (Foundation › Architecture constraint). No nav item is `aria-current` (nav-item-active); dots per graph-rail. |
| Graph fails to load       | Graph content slot            | Sigma init error or empty graph: the shell stays mounted, the rail stays, the content slot shows an inline error (`graph.loadError`) with a "Back to Classic" action (`graph.backToClassic`); the top-bar toggle still works. Flow 2 failure path. |
| Graph canvas during push  | Sigma container               | The graph container observes its own size (Interaction Primitives › Push transition, mitigation 4), so the push transition neither clips nor recentres the graph. |
| Reduced motion            | Sidebar, toggle, tooltip      | `prefers-reduced-motion: reduce` → width change is instant, labels appear without slide, segmented thumb jumps, tooltip fade removed. Hover-intent and leave delays are unchanged (they are timing, not motion).            |
| Dark mode                 | Entire shell                  | Every component swaps to its `-dark` tokens (`DESIGN.md › Colors`). Flyout shadow uses the dark shadow. Theme follows the top-bar theme control (light / dark / system).                                                     |
| Focus inside, pointer out | Sidebar                       | Stays `hover-expanded` while `focusLatch` is set; collapses after the 300ms timer once focus leaves the sidebar, unless `Esc` already collapsed it (Sidebar state machine). |
| AI chat panel open        | Layout                        | The AI chat panel takes width first; the sidebar push still applies; content column may hit `min-width: 0` — pages are responsible for their own min widths.                                                                   |
| Contact detail + LinkedIn column | `/contacts/:id` layout | An "Enrich" button (LinkedIn icon) in the contact header opens the LinkedIn enrichment column on the right, in flow: 380px wide, 350px below 1400px (decision 2026-10-04). It holds the former LinkedIn tab's content (connect, search and save the profile URL, profile view, check for updates, Enrich with AI); suggested updates show inside the column, next to the contact's Information, and are kept while the column stays open. The LinkedIn tab is removed from the tab bar. At ≥1400px the column and the sidebar push both apply. Below 1400px the column takes priority while it is open: the sidebar stays `rail` — pointer and hot-zone hover-expand are suppressed and a stored `pinned` is not applied (it applies again when the column closes); keyboard focus-expand still works (decision 2026-10-04). The LinkedIn profile is a native view that paints above the page, so it is shown only while nothing can draw over it (decision 2026-10-05, "swap in place"): when "Check for updates" returns suggestions, the review replaces the profile view in the column, and "Apply selected updates" or "Dismiss" brings the view back; the view is also hidden while a modal, the command palette, a popover or a menu is open, and returns when it closes. Tooltips do not hide it. |
| Not Found / dev routes    | Sidebar                       | No item `aria-current`; everything else normal.                                                                                                                                                                             |

## Interaction Primitives

**Hover intent and leave timing**

| Timing        | Value                                              | Condition (Sidebar state machine owns the transitions)                                                                                   |
| ------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Hover open    | 150ms pointer rest inside the rail or hot-zone     | `expandOnHover` on; no velocity heuristic; hovering the Menu button never opens.                                                          |
| Focus open    | Immediate                                          | Keyboard focus entering the sidebar from outside (`:focus-visible`), edge-triggered, sets `focusLatch`; pointer-click focus and focus returning from the activity popover never arm it. |
| Leave close   | 300ms after the pointer leaves rail + flyout       | Only if `focusLatch` is clear and the activity popover is closed. `Esc` (focus inside, no popover/modal open) closes immediately and clears the latch. |
| Tooltip       | 300ms open delay on hover, 0ms on focus            | Pin, Menu button, top-bar buttons only (Components › tooltip).                                                                            |

Hover-expand is suppressed entirely while a modal is open (`selectModalOpen`), and on `/contacts/:id` below 1400px while the LinkedIn column is open (State Patterns), where a stored `pinned` is also not applied. With `expandOnHover` off nothing opens automatically; pin / Menu button / `⌘B` are the only expanders.

**Push transition**

- The sidebar's in-flow width animates `{spacing.rail-width}` ⇄ `{spacing.pinned-width}` over **180ms ease-out**. Labels fade/slide over the same 180ms. Elevation toggles instantly at the end of the open transition and at the start of the close.
- **Reflow jitter.** Pushing content means the content column re-lays out on every frame of the width transition — tables, the graph canvas and virtualised lists can stutter. The implementation must apply every mitigation below. An overlay fallback was rejected by decision (2026-10-02, including below 1024px): if jitter remains unacceptable on 13-inch displays, the lever is a shorter or instant width change, never an overlay.

| #   | Mitigation                              | Rule                                                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Transition the sidebar only             | Animate `width` on the sidebar element; never `margin`/`padding` on the content.                                                                                                                                                                                                                        |
| 2   | Content column stays fluid              | `min-width: 0` and `flex: 1`, so it reflows without forcing scrollbars mid-transition.                                                                                                                                                                                                                  |
| 3   | No content animation during the push    | `data-sidebar-transitioning` is set on the sidebar root on `transitionstart`, cleared on `transitionend` and mirrored as `transitioning` in the slice; pages may pause their own enter animations while it is set.                                                                                   |
| 4   | Graph canvas resizes itself (owner)     | The Sigma container observes its own size with a `ResizeObserver` and calls `sigma.resize()` then `refresh()` with the camera's graph-space centre preserved — never `resetView` — so the canvas is neither clipped mid-transition nor recentred by 100px on every hover-expand. It does not depend on a sibling's `transitionend`. The canvas must not be created while its container is 0px wide (`useContainerWidthReady` keeps gating first paint). Under reduced motion the single instant width change produces one resize. |
| 5   | Reduced motion                          | Suppress the transition entirely under `prefers-reduced-motion`.                                                                                                                                                                                                                                        |

**Keyboard**

| Key                       | Where                         | Effect                                                                                     |
| ------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `Tab` / `Shift+Tab`       | Global                        | Tab stops in order: Menu button → pin (only when expanded; `visibility: hidden` on the rail so the order never mutates) → the nav roving set (one stop; entry = the `aria-current` item, else Dashboard) → status row button (when interactive) → content. Focus entering or leaving the sidebar: Sidebar state machine. |
| `↑` / `↓`                 | Inside rail                   | Move between items across groups, Settings included (roving tabindex; one tab stop for the whole nav). Inside the graph rail's `radiogroup`: select within the group only. |
| `Home` / `End`            | Inside rail                   | First / last item (Dashboard / Settings).                                                  |
| `Enter` / `Space`         | Nav item                      | Activate (navigate or switch to Graph); focus stays on the item and the panel stays expanded (Sidebar state machine). |
| `Esc`                     | Inside sidebar                | Collapses `hover-expanded` (semantics: Sidebar state machine › `Esc` row). When the graph is shown (Graph mode or the Classic `/network` page), its single `Esc` handler, owned by `KnowledgeGraphView` (architecture AD-107), runs first in the capture phase — if it called `preventDefault()`, the sidebar ignores the event; otherwise the sidebar handles the event. |
| `⌘B` / `Ctrl+B`           | Global, except text editing   | Toggle `pinned`; announced (Shell status region). Decision 2026-10-02: the backslash chord was rejected (Swiss/French keyboards). Precedence: the ⌘B predicate below. No-op below 1024px (Sidebar state machine). |
| `⌘K` / `Ctrl+K`           | Global (existing)             | Command palette.                                                                           |
| `⌘⇧A` / `Ctrl+Shift+A`    | Global (existing)             | AI chat panel.                                                                             |
| `←` / `→`                 | View-mode toggle              | Switch Classic / Graph.                                                                    |

**⌘B predicate** (owner). The handler is a `keydown` listener on `window` in the **bubble phase**; it intercepts the event — and only then calls `preventDefault()` — if and only if:

- `!event.defaultPrevented` (Tiptap/ProseMirror handles Mod-B on its root first — bold wins);
- the target is not a text-entry target: `!event.target.closest('input, textarea, [contenteditable="true"], [role="textbox"], [role="combobox"], select, .ProseMirror')`, implemented once as `isTextEntryTarget()` in `hooks/ui/`, which replaces the graph hook's `isEditableTarget`;
- `(event.metaKey XOR event.ctrlKey) && !event.altKey && !event.shiftKey` (so ⌘⇧B, ⌥⌘B and macOS Ctrl+B in a text field are untouched);
- `event.key.toLowerCase() === 'b'` (CapsLock-safe);
- no modal is open (`selectModalOpen` is false; no DOM query);
- and `⌘B` / `CmdOrCtrl+B` is **never registered as an Electron `Menu` accelerator**. An accelerator would fire in the main process before the renderer sees the event and make the text-field precedence unenforceable. Today no `setApplicationMenu` call exists, so Electron's default menu is in place and binds no ⌘B; keep it that way.

**Focus-visible** uses `{colors.focus-ring}` as a 2px ring with 2px offset on every shell control; hover tint never substitutes for focus. The rail's `overflow` must not clip the ring.

**Mouse** — click to navigate; no drag-resize of the sidebar (widths are fixed by design); no right-click menus in the shell this round.

**Banned:** hover-only affordances without a keyboard path; animating content on sidebar open; tooltips with `title=`; sidebar width that depends on route; registering `⌘B` as an Electron accelerator (⌘B predicate); per-item tooltips on rail nav items.

## Accessibility Floor

WCAG 2.1 AA is the floor (consumer-product stakes, memlog decision). Every contrast ratio is owned by `DESIGN.md › Colors` and is not restated here.

- The sidebar is a `<nav aria-label="Main navigation">` landmark in both modes, so the shortcut-to-landmark experience is identical (sidebar-rail); section group labels always name their `<ul>` (nav-section-label).
- Every rail item has an `aria-label` (label + count when badged, via `navigation.itemWithCount`); tooltips exist only where no label ever appears (Components › tooltip). `title=` is not an acceptable substitute anywhere.
- The active item carries `aria-current="page"`; in Graph mode none does (nav-item-active).
- Badge counts are announced as part of the item name, not as a separate live region; count changes are not announced (they are visible on return to the item).
- One always-mounted `sr-only` `role="status"` region in the sidebar footer (Shell status region) is the shell's only live region; the status row button and the offline row are not live. What it announces, and when, is owned by that table.
- The pin and the Menu button are `<button aria-pressed>` with one shared name per state: "Pin sidebar" / "Unpin sidebar"; below 1024px both are `aria-disabled` and named "Window too narrow to pin" (Sidebar state machine › rail (< 1024px)). Pin and unpin are announced; hover-expansion never is (Shell status region).
- The `hover-expanded` state is reachable without a mouse: keyboard focus entering the sidebar expands it (latched; pointer-click focus does not latch); `Esc` collapses it with focus kept; `⌘B` pins (outside text fields, per the ⌘B predicate). Hover-expand and `⌘B` are suppressed while an `aria-modal` dialog is open.
- The activity popover is a `role="dialog"` with managed focus and `Esc` to close (Components › activity-popover).
- Reduced motion honoured (State Patterns); no information is conveyed by motion alone.
- The active bar `{colors.nav-active-bar}` is a ≥3:1 indicator on its own in both modes (`DESIGN.md › Colors › nav-active-bar`); tint, bold label (flyout/pinned) and `aria-current` still accompany it. The pressed pin / Menu button use the same bar colour on the active tint. The orange wordmark "FLOW" is decorative and `aria-hidden`.
- Minimum hit targets (owner): rail rows 36 × 64px (the full rail width is the pointer target — exceeds the 24 × 24 minimum of SC 2.5.8 (WCAG 2.2)), 36px flyout rows, 32px top-bar buttons, 28px status row, 26px pin. The 44px AAA size is not pursued (`[NOTE FOR UX]` the pin is below the 44px desktop-comfort size; acceptable at AA, flag if AAA is ever pursued).
- The "Expand sidebar on hover" setting (State Patterns › Expand on hover off) is the non-hover path: with it off a Tab-through never reflows the page and a magnifier user never loses the viewport.
- The rail badge dot uses its own token `{colors.badge-dot}` with a ring in the row's own background, so the dot stays ≥3:1 on an active row in both modes (`DESIGN.md › Colors › badge-dot`).

## Responsive & Platform

| Window width      | Sidebar default                                     | Notes                                                                                                   |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| < 1024px          | `rail` forced                                       | Hover-expand still pushes (no overlay); pin is a no-op with tooltip `sidebar.pinTooNarrow` (Sidebar state machine › rail (< 1024px)). |
| 1024–1400px       | `rail` (hover-expand available)                     | Labels come from the 200px flyout.                                                                      |
| > 1400px          | `pinned` `[ASSUMPTION]`                             | Default only applies when no preference is stored.                                                      |

Provenance: this table reconciles the ux-spec breakpoints (`<1100` collapsed + hover; 200px narrow and 240px standard states) with the live 1024 breakpoint, the 200px flyout and the 264px expanded panel.

- Minimum supported window is 1024px wide (ux-spec `lg`); the shell is not designed below it.
- **macOS:** traffic lights occupy the top-left; the Menu button sits at `{spacing.traffic-light-clearance}`; the whole top bar is a drag region. Shortcuts render with ⌘.
- **Windows / Linux:** the app uses the **native frame** there (no `titleBarStyle`, no `titleBarOverlay` in `windowManager.ts`): the OS title bar, window controls and Electron's default menu bar sit *above* the 52px top bar. The top bar therefore has **no drag region and no window controls**; the Menu button sits 16px from the left `[ASSUMPTION]`; shortcuts render as Ctrl+B / Ctrl+K / Ctrl+Shift+A. The inset rounded container stays (it is part of the brand, not a macOS artefact). Platform via `window.electron.platform`. The extras mock's frame C (window controls inside the bar) does not describe the shipped frame: [extras-activity-popover-first-run-winlinux.html](./mockups/extras-activity-popover-first-run-winlinux.html).
- **Touch-only input** (Windows touch laptops): no hover — the Menu button, the pin and Ctrl+B cover expansion; nothing is hover-only.
- Graph mode and Classic mode share the same widths and defaults.

## Key Flows

### Flow 1 — Nadia clears the duplicates dot (enterprise sales lead, 13-inch MacBook Air, window at 1280px, rail default)

1. Nadia opens PersonalFLOW after a CSV import ran overnight. The rail is 64px; the Duplicates icon carries a red dot; the status row shows a blue dot.
2. Her pointer drifts to the rail and rests; after 150ms the flyout pushes the contact table 200px right. Labels slide in: VIEWS, SMART LISTS, LIBRARY. Duplicates reads "Duplicates · 3", the status row reads "1 running · 63%". (Alternate: `⌘K` or the top-bar pill opens the palette and "duplicates" jumps her straight there.)
3. Curious about the import, she clicks the status row: the activity popover opens to the right of the panel with the import card ("CSV import · 63%", Cancel) and a "View all activity" link; focus lands on Cancel. She presses `Esc` — focus returns to the status row and the panel stays open (the popover held it). She hovers Duplicates and clicks. The Duplicates page mounts under the still-open panel; as her pointer moves onto the table the panel collapses 300ms later.
4. The Duplicates item now shows the active tint, the 2px accent bar and full-opacity icon on the rail; the dot remains until the count hits 0.
5. She merges three groups; the badge count ticks 3 → 2 → 1 → 0 and the dot disappears without announcement.
6. **Climax:** she glances at the rail — no red dot, Duplicates still active, the status row's blue dot now gone too (import finished). She never pinned anything, never lost 200px of table, and knows from the rail alone that the inbox of her CRM is clean.

**Failure path — offline during hover:** at step 2 the Wi-Fi drops. The amber offline row appears above Settings inside the open flyout ("Offline"), the shell status region announces "Offline — changes are saved on this device" once, and the rail shows an amber dot after the flyout closes. When the connection returns the region says "Back online" once. Nothing is disabled: Duplicates merging is local, and the row disappears when the connection returns.

### Flow 2 — Marc pins and goes to the graph (networker, 27-inch display, window at 2200px, pinned default)

1. First launch on this machine: no stored preference, width > 1400, so the sidebar opens `pinned` at 264px with no shadow.
2. Marc prefers hover-expand. He clicks the pin (tooltip "Unpin sidebar ⌘B"); the pointer is inside, so the panel stays open as `hover-expanded` — now with the flyout shadow and rounded right edge — and collapses to the rail when he moves off.
3. He clicks Network in VIEWS. View mode switches to Graph; the graph content replaces the routed page *under the same shell* and the rail's content slot swaps: same brand mark, same 64px, Work Relationships / Tag Linked as the view-mode group, the same footer (status row, Settings) at the bottom. No nav item is `aria-current` — the top-bar toggle's Graph segment is checked.
4. He hovers the graph rail: the flyout pushes the canvas 200px, revealing the view-mode labels and the Network-stats tiles (navy numerals on the light tiles). The Sigma canvas resizes itself with the camera centre preserved — the graph neither clips nor jumps.
5. He decides he wants labels while exploring and presses `⌘B` (focus is on the canvas, not in a text field). The panel pins; the Menu button's name and tooltip now read "Unpin sidebar" and it shows `aria-pressed="true"`.
6. **Climax:** he flips the top-bar toggle back to Classic. The route restores and the rail's content slot swaps back to the classic groups at exactly the same 264px pinned width, same mark, same Settings position — the sidebar did not move a pixel across the mode switch, because it was never unmounted (Foundation › Architecture constraint). One preference, one shell, two content slots.

**Failure path — graph fails to load:** at step 3 Sigma throws on init (or the graph is empty). The shell stays mounted and the rail stays where it is; the content slot shows an inline error ("The graph could not be loaded.") with a "Back to Classic" action, and the top-bar toggle still works. Marc clicks Back to Classic; the route restores and nothing in the sidebar has changed.

### Flow 3 — Sophie reaches Settings without a mouse (keyboard-first user, external keyboard, light mode, 1440px window)

1. Sophie lands on Contacts. She presses `Tab`: focus goes to the Menu button; tooltip "Pin sidebar ⌘B" shows.
2. `Tab` again: focus enters the sidebar on Contacts (the `aria-current` item). Because focus entered from outside, the sidebar expands immediately (no 150ms wait, latch set) and pushes content; the label is visible, so no tooltip is needed or shown.
3. She presses `End`: focus jumps to Settings, the last item. `↑` would step back through Bookmarks, Re-check Queue…; she does not need to.
4. **Climax:** `Enter`. Settings mounts; focus stays on the Settings item and the panel stays open — the latch holds while focus is inside. She presses `Tab` into the page; focus leaves the sidebar and 300ms later it collapses to the rail, showing Settings with the active tint and bar. She never touched the trackpad and never saw the 150ms hover timer — the keyboard path is first-class, not a fallback.
5. Later she wants labels permanently: `⌘B` pins; the Menu button's `aria-pressed` flips to true and its name to "Unpin sidebar", and the status region announces "Sidebar pinned" once.

**Failure path — Esc mid-navigation:** at step 3 she changes her mind and presses `Esc`: the latch clears and the flyout collapses even though focus is still inside, on the Settings rail item (its `aria-label` still names it). `↑` to Bookmarks does not reopen the panel; `Tab` out and back in does.

## Open Questions

None — all items resolved on 2026-10-02 (Network → Graph mode; pill in the top bar; `⌘B` with text-field precedence; push below 1024px with pin no-op; activity popover; no Re-check badge until a source exists; one-time first-run hint; `spacious` retired; one global pinned preference).
