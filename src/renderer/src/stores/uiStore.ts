// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Store — Zustand store for UI state management.
 *
 * Composed from focused slices, one per responsibility:
 * - View mode (classic / graph), leaving Graph mode (`navigateClassic`)
 *                                           → ./ui/viewModeSlice
 * - Graph view sub-state + refresh trigger  → ./ui/graphSlice
 * - Drawer (entity detail panel)            → ./ui/drawerSlice
 * - Sidebars (details / enhancement / AI)   → ./ui/sidebarSlice
 * - Left nav rail (rail / hover-expanded / pinned) → ./ui/navRailSlice
 * - Status announcements (`announce`, AD-111) → ./ui/statusSlice
 * - Global modals (add contact / company / confirm), command palette,
 *   modal / layer presence counters      → ./ui/modalSlice
 * - Task quick-create dialog (`t`)          → ./ui/taskComposerSlice
 * - Global loading overlay                  → ./ui/loadingSlice
 * - Table pagination (persisted)            → ./ui/paginationSlice
 *
 * This module is the composition root and the stable public entry point: it
 * builds `useUIStore` from the slice creators and re-exports the types,
 * selectors, and schemas consumed elsewhere, so existing import paths are
 * unchanged.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import { createDrawerSlice } from './ui/drawerSlice';
import { createGraphSlice } from './ui/graphSlice';
import { createLoadingSlice } from './ui/loadingSlice';
import { createModalSlice } from './ui/modalSlice';
import { createNavRailSlice } from './ui/navRailSlice';
import { createPaginationSlice } from './ui/paginationSlice';
import { createSidebarSlice } from './ui/sidebarSlice';
import { createStatusSlice } from './ui/statusSlice';
import { createTaskComposerSlice } from './ui/taskComposerSlice';
import { createViewModeSlice } from './ui/viewModeSlice';

import type { UIStore } from './ui/types';

// Public type + value re-exports (preserve existing import paths)
export type {
  ClassicRouter,
  ConfirmationOptions,
  GraphModeState,
  GraphStats,
  NavRailSlice,
  NavRailState,
  Announcement,
  AnnouncementParams,
  PinBlockReason,
  PaginationSort,
  SidebarMode,
  TablePaginationState,
  UIStore,
  ViewMode,
} from './ui/types';

export { PIN_BLOCKED_ANNOUNCEMENT } from './ui/navRailSlice';

export {
  paginationStateSchema,
  storedPaginationSchema,
} from './ui/paginationSlice';

export {
  selectConfirmationModal,
  selectDrawer,
  selectGlobalAddCompanyModal,
  selectGlobalAddModal,
  selectGlobalLoading,
  selectExpandOnHover,
  selectGraphMode,
  selectLayerOpen,
  selectLinkedInHoldsRail,
  selectModalOpen,
  selectNavRailState,
  selectAnnouncement,
  selectPinAvailable,
  selectPinBlockReason,
  selectPinPressed,
  selectRailHintSeen,
  selectSidebarTransitioning,
  selectSidebars,
  selectViewMode,
  selectViewportCompact,
} from './ui/selectors';

export const useUIStore = create<UIStore>()(
  devtools(
    (...a) => ({
      ...createViewModeSlice(...a),
      ...createGraphSlice(...a),
      ...createDrawerSlice(...a),
      ...createSidebarSlice(...a),
      ...createNavRailSlice(...a),
      ...createStatusSlice(...a),
      ...createModalSlice(...a),
      ...createTaskComposerSlice(...a),
      ...createLoadingSlice(...a),
      ...createPaginationSlice(...a),
    }),
    { name: 'ui-store' }
  )
);
