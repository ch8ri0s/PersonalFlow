---
type: decision
title: App shell architecture spine (2026-10-03)
date: '2026-10-03T00:00:00.000Z'
ingested_via: 'mcp:put_page'
ingested_at: '2026-10-03T07:32:28.985Z'
source_kind: 'mcp:put_page'
tags:
  - architecture
  - bmad-architecture
  - personalflow
  - renderer
  - shell
---

# Renderer application shell — architecture spine, final 2026-10-03

Spine: `_bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-shell-2026-10-03/ARCHITECTURE-SPINE.md` (feature altitude, AD-101..AD-117, under the initiative spine AD-1..AD-20). Explainer: `shell-explainer.html` in the same folder. Driving UX: `ux-designs/ux-PersonalFlow-2026-10-02/`.

## User decisions

- One `AppShell` as a pathless react-router layout route; `AppLayout` and `GraphLayout` deleted; only the content slot swaps (Outlet in Classic, lazy graph canvas in Graph).
- Shell-less routes (welcome, onboarding, OAuth callback) win over a stored Graph mode. Fixes a real bug: a stored Graph mode made the OAuth callback render the canvas, so Gmail OAuth never completed.
- Sidebar state in a new `uiStore` slice `navRailSlice`; `useSidebar` deleted. One selector `selectNavRailState` returns the `data-state` strings; intents record facts, one controller hook commits, times and guards.
- Shell preferences (`sidebarMode`, `expandOnHover`, `railHintSeen`) in renderer localStorage through one `readPref`/`writePref` helper; raw string values; no IPC.
- Navigating to a page from Graph mode exits Graph mode through one action, `navigateClassic(path)`; ESLint bans `useNavigate` in graph code and the command palette.

## Notable rules from review

- One `window` keydown listener in the shell; only ⌘B has the text-entry guard; Graph `Escape` handling merged into one capture-phase handler that yields to modals and popovers.
- One modal-open signal `selectModalOpen` fed by `useModalPresence` (no DOM `aria-modal` queries).
- Content measures itself (`ResizeObserver` → sigma `scheduleRefresh()`); the graph canvas subscribes to `kg:change` (today `graphRefreshTrigger` has no reader).
- Focus moves only after command-palette navigation (via `onCloseAutoFocus` → `#shell-main`); rail navigation keeps focus.
- Legacy `personalflow:sidebarCollapsed` migrates in the same change that deletes `useSidebar`.

## Review gate

Rubric, adversarial, currency and reconcile lenses, then a 13-agent fix workflow and an Opus re-check (17 further findings) — all closed; lint clean.
