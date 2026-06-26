# uiStore Slices Refactor — Design

**Date:** 2026-06-17
**Branch:** `feature/refactor-uistore-slices`
**Goal:** Fix the `uiStore.ts` god file flagged by Sentrux (modularity bottleneck) by splitting a 783-line monolithic Zustand store into focused, independently-testable slices — behavior-preserving, public API unchanged.

## Problem

`src/renderer/src/stores/uiStore.ts` (783 lines) is a god object: one `create()` call mixing **7 distinct responsibilities** (view mode, graph mode, drawer, sidebars, global modals, global loading, table pagination). It has **27 importers** (high fan-in) and **no test coverage**. Sentrux's worst quality factor for the repo is modularity (raw 0.33); a high-fan-in god store is a prime contributor.

## Approach: Zustand "slices pattern"

Split the store into per-responsibility slice creators, composed in a thin entry point. Each slice is a `StateCreator<UIStore, [['zustand/devtools', never]], [], SliceShape>`; the root spreads them into one `create()` call. Because every slice creator is typed over the **full** store, cross-slice actions (e.g. `switchToClassic` resetting graph overlays + pagination via `get()`) keep working without ceremony.

**The public API is the contract** — preserving the exact `useUIStore` export, `UIStore` type, all 9 selectors, exported types, and both Zod schemas means none of the 27 importers change. Only the actually-consumed symbols are `useUIStore`, `ViewMode`, `GraphViewMode`, `GraphStats`, `selectViewMode`, `selectGraphMode`, but all current exports are re-exported for a zero-breakage guarantee.

### File layout (`src/renderer/src/stores/ui/`)

| File | Owns |
|------|------|
| `types.ts` | All shared types + per-slice interfaces + `UIStore` union + `UISliceCreator<T>` alias |
| `viewModeSlice.ts` | `viewMode`, `lastClassicRoute` + `setViewMode`, `switchToGraph`, `switchToClassic` (cross-slice via `get()`) |
| `graphSlice.ts` | `graphMode`, `graphRefreshTrigger` + all graph actions + `triggerGraphRefresh` |
| `drawerSlice.ts` | `drawerOpen`, `selectedEntityId` + `toggleDrawer`, `closeDrawer` |
| `sidebarSlice.ts` | 4 sidebar booleans + setters/togglers |
| `modalSlice.ts` | Global add-contact modal, add-company modal, confirmation modal (incl. async `handleConfirm`) |
| `loadingSlice.ts` | `globalLoading`, `loadingMessage` + `setGlobalLoading` |
| `paginationSlice.ts` | Pagination state + localStorage persistence + `paginationStateSchema`, `storedPaginationSchema` |
| `selectors.ts` | All 9 `select*` functions |

`stores/uiStore.ts` becomes the composition root: builds `useUIStore` from the slice creators and re-exports types, selectors, and schemas so every existing import path is byte-identical.

### localStorage behavior (must be preserved exactly)

- `viewMode` key — read on init (`getInitialViewMode`), written by `setViewMode`/`switchToGraph`/`switchToClassic`, all wrapped in try/catch.
- `paginationState` key — read+validated via `storedPaginationSchema` on init (`getInitialPaginationState`), written by `setPaginationFor`/`resetPaginationFor`, all try/catch.

## Testing (characterization-first)

No tests exist today. Add `tests/unit/stores/uiStore.test.ts` (happy-dom project — `localStorage` available) capturing current behavior **before** refactoring:

- localStorage init: `viewMode` valid/invalid/missing; `paginationState` valid/corrupt/missing → schema fallback.
- `switchToGraph` sets viewMode + lastClassicRoute and persists.
- `switchToClassic` returns route, closes graph overlays, resets the returning table's `pageIndex` while keeping `pageSize`/`sort`.
- One representative action per slice (drawer toggle, sidebar toggle, modal open/close, `handleConfirm` success + error keeps modal open, loading set, pagination set/reset + persistence, `triggerGraphRefresh` increments).
- Selectors return the expected projections.

Tests must be **green against the monolith first**, then stay green after the split (behavior-preserving).

## Verification

- `npm run typecheck` (delete `*.tsbuildinfo` first — interface changes).
- `npm run lint` (`--max-warnings=0`).
- Renderer/store test project green.
- Sentrux `rescan` + `health` to confirm modularity does not regress (the monolith becomes ~9 small cohesive files).

## Out of scope

No behavior changes, no new features, no changes to importers, no other god files (one-file scope per the agreed plan).
