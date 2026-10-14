// SPDX-License-Identifier: EUPL-1.2
/**
 * UI store selectors — stable projections for performance-optimized component
 * subscriptions.
 */

import type { NavRailState, UIStore } from './types';

/**
 * The derived left-sidebar state: `pinned` renders the expanded sidebar,
 * `rail` the collapsed one. These become the sidebar root's `data-state`
 * strings in Story 87.2.
 */
export const selectNavRailState = (state: UIStore): NavRailState =>
  state.sidebarMode === 'pinned' ? 'pinned' : 'rail';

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

export const selectLastClassicRoute = (state: UIStore) =>
  state.lastClassicRoute;
