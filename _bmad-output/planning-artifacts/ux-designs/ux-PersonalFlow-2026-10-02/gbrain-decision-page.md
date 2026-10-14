---
type: decision
title: App shell / left navbar UX decisions (2026-10-02)
date: '2026-10-02T00:00:00.000Z'
ingested_via: 'mcp:put_page'
ingested_at: '2026-10-02T21:23:42.013Z'
source_kind: 'mcp:put_page'
tags:
  - bmad-ux
  - navigation
  - personalflow
  - sidebar
  - ux
---

# App shell navigation — decisions from the 2026-10-02 BMad UX round

Spines: `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-10-02/DESIGN.md` + `EXPERIENCE.md` (status: final). Mocks in `mockups/`, reviews in `review-*.md`, consolidated `validation-report.md`.

## Chosen direction (inspired by the notis.ai Electron app)

- **Rail + hover flyout, push layout**: 64px icon rail always anchored; pointer rest (150ms) / keyboard focus entry / left-edge hot-zone expands to a 264px panel that PUSHES content (overlay explicitly rejected); collapses 300ms after leave unless pinned.
- **Pin** control + top-bar Menu button + **⌘B** (Ctrl+B) toggle pinned; `⌘\` rejected (Swiss/French keyboards). ⌘B is not intercepted inside text-entry targets and must never be an Electron Menu accelerator.
- **States**: `rail` ⇄ `hover-expanded` ⇄ `pinned`; owned by a new `uiStore` `navRailSlice`; persisted key `personalflow:sidebarMode` with migration from `personalflow:sidebarCollapsed`. Below 1024px: rail forced, hover still pushes, pin is a no-op with "Window too narrow to pin". Settings toggle "Expand sidebar on hover" (default on).
- **Nav**: VIEWS = Dashboard, Contacts, Companies, Network (= Graph mode); SMART LISTS = Duplicates (badge), AI Suggestions, Re-check Queue (no badge yet); LIBRARY = Bookmarks; footer = status row + Offline + Settings. Merge History reachable from Duplicates only.
- **Active state**: tinted row + 2px left bar (light `#C2410C`, dark `#F2994A`) + bold label — no solid orange pill. Rail items: `aria-label`, no per-item tooltip (labels appear on hover/focus).
- **Activity**: compact status row ("N running · NN%", "1 failed" has priority) + popover (`@radix-ui/react-popover` to add; `side="right"`). One sr-only `role="status"` region announces count/offline/pin changes; percent never announced.
- **Top bar**: ⌘K command pill moves into the top bar left of the Classic|Graph toggle (`no-drag`); content-column trigger removed.
- **Graph mode parity**: same shell; graph rail has no Network item and no `aria-current`; Sigma container must ResizeObserver → `sigma.resize()` during push.

## Architecture handoff

`[NOTE FOR ARCHITECTURE]` the shell (TopBar + sidebar frame + footer) must be mounted ONCE above the Classic/Graph switch (an `AppShell`); today `AppRoutes.tsx` mounts `GraphLayout` above `<Routes>` and each layout owns its own `useSidebar()`.

## Test hooks

Keep `sidebar-toggle-btn`, `view-mode-*`, `topbar-*`; new `sidebar` + `data-state`, `sidebar-nav-link-<route>`; alias old state-prefixed ids and `content-command-palette-trigger` → `topbar-command-pill` for one release; first-run hint suppressed when `window.__E2E__`.
