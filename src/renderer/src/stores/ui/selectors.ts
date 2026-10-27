// SPDX-License-Identifier: EUPL-1.2
/**
 * UI store selectors — stable projections for performance-optimized component
 * subscriptions.
 */

import type { NavRailState, PinBlockReason, UIStore } from './types';

/**
 * The LinkedIn column holds the rail: open below
 * `NAV_DEFAULT_PINNED_MIN_WIDTH` (AD-105). It withholds a stored `pinned` and
 * blocks pointer / hot-zone expansion, never focus expansion.
 */
export const selectLinkedInHoldsRail = (state: UIStore): boolean =>
  state.enhancementSidebarOpen && state.viewportCompact;

/**
 * The derived left-sidebar state, verbatim the sidebar root's `data-state`
 * (AD-104): `pinned` when the stored mode is pinned, the window is not
 * narrow and the LinkedIn column does not hold the rail; else
 * `hover-expanded` while the controller committed a hover or focus latch;
 * else `rail`. A narrow window never rewrites `sidebarMode`.
 */
export const selectNavRailState = (state: UIStore): NavRailState => {
  if (
    state.sidebarMode === 'pinned' &&
    !state.viewportNarrow &&
    !selectLinkedInHoldsRail(state)
  ) {
    return 'pinned';
  }
  return state.hoverExpanded || state.focusLatch ? 'hover-expanded' : 'rail';
};

/**
 * Why pinning is blocked now (AD-104): `too-narrow` below
 * `NAV_PIN_MIN_WIDTH` (it wins), else `linkedin-column` while the LinkedIn
 * column holds the rail, else `null`.
 */
export const selectPinBlockReason = (state: UIStore): PinBlockReason | null => {
  if (state.viewportNarrow) return 'too-narrow';
  if (selectLinkedInHoldsRail(state)) return 'linkedin-column';
  return null;
};

/** The pin and the Menu button can pin / unpin now. */
export const selectPinAvailable = (state: UIStore): boolean =>
  selectPinBlockReason(state) === null;

/**
 * The pin and the Menu button read pressed: the stored intent, so a `pinned`
 * the window or the LinkedIn column withholds still reads pressed.
 */
export const selectPinPressed = (state: UIStore): boolean =>
  state.sidebarMode === 'pinned';

/** The latest status announcement (rendered by Story 88.1's region). */
export const selectAnnouncement = (state: UIStore) => state.announcement;

/** The sidebar root's own width transition runs (`data-sidebar-transitioning`). */
export const selectSidebarTransitioning = (state: UIStore): boolean =>
  state.transitioning;

/** The "Expand sidebar on hover" preference (Settings, Story 87.11). */
export const selectExpandOnHover = (state: UIStore): boolean =>
  state.expandOnHover;

/** The first-run rail hint was shown or ruled out (Story 87.11). */
export const selectRailHintSeen = (state: UIStore): boolean =>
  state.railHintSeen;

/** The window is narrower than `NAV_DEFAULT_PINNED_MIN_WIDTH`. */
export const selectViewportCompact = (state: UIStore): boolean =>
  state.viewportCompact;

export const selectSidebars = (state: UIStore) => ({
  details: state.detailsSidebarOpen,
  enhancement: state.enhancementSidebarOpen,
  ai: state.aiSidebarOpen,
  aiAssistant: state.aiAssistantOpen,
});

/**
 * The one "is a modal open" check (AD-107): any counted modal, or the command
 * palette. Popovers and menus (`layerCount`) never make it true. Never infer
 * modal state from DOM attributes instead.
 */
export const selectModalOpen = (state: UIStore): boolean =>
  state.modalCount > 0 || state.commandPaletteOpen;

/** True while any non-modal layer (popover, menu) is open. Tooltips never count. */
export const selectLayerOpen = (state: UIStore): boolean =>
  state.layerCount > 0;

export const selectConfirmationModal = (state: UIStore) => ({
  isOpen: state.confirmationModalOpen,
  isLoading: state.confirmationModalLoading,
  options: state.confirmationOptions,
});

export const selectGlobalLoading = (state: UIStore) => ({
  loading: state.globalLoading,
  message: state.loadingMessage,
});

export const selectDrawer = (state: UIStore) => ({
  isOpen: state.drawerOpen,
  entityId: state.selectedEntityId,
});

export const selectGlobalAddModal = (state: UIStore) => ({
  isOpen: state.showGlobalAddModal,
  isSubmitting: state.submittingContact,
  initialData: state.globalAddModalInitialData,
});

export const selectGlobalAddCompanyModal = (state: UIStore) => ({
  isOpen: state.showGlobalAddCompanyModal,
  initialData: state.globalAddCompanyModalInitialData,
});

export const selectViewMode = (state: UIStore) => state.viewMode;

export const selectGraphMode = (state: UIStore) => state.graphMode;
