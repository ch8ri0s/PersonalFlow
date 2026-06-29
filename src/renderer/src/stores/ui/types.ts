// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Store types — shared type definitions and per-slice interfaces.
 *
 * The store is composed from focused slices (view mode, graph, drawer,
 * sidebars, modals, loading, pagination). Each slice creator is typed over the
 * full {@link UIStore} so cross-slice actions can read/write other slices via
 * `get()`.
 */

import type { StateCreator } from 'zustand';

// =============================================================================
// Domain types
// =============================================================================

export type ViewMode = 'classic' | 'graph';

export type GraphViewMode =
  | 'allRelationships'
  | 'workRelationships'
  | 'tagLinked';

export interface GraphStats {
  nodeCount: number;
  edgeCount: number;
  entityTypeCounts: Record<string, number>;
  availableTags: Array<{ id: string; name: string; color?: string }>;
}

export interface GraphModeState {
  centerEntityId: string | null;
  selectedNodeId: string | null;
  selectedNodeLabel: string | null;
  selectedNodeEntityType: string | null;
  zoom: number;
  searchOverlayOpen: boolean;
  filterPanelOpen: boolean;
  nodeDetailOpen: boolean;
  degrees: number;
  graphViewMode: GraphViewMode;
  minSeedConnections: number;
  selectedRelations: string[];
  selectedTags: string[];
  graphStats: GraphStats;
}

export type PaginationSort = {
  field: string;
  direction: 'asc' | 'desc';
} | null;

export interface TablePaginationState {
  pageIndex: number;
  pageSize: number;
  sort: PaginationSort;
}

export interface ConfirmationOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export type PaginationTable = 'contacts' | 'companies';

// =============================================================================
// Slice interfaces
// =============================================================================

export interface ViewModeSlice {
  viewMode: ViewMode;
  lastClassicRoute: string;
  setViewMode: (mode: ViewMode) => void;
  switchToGraph: (currentRoute: string) => void;
  switchToClassic: () => string;
}

export interface GraphSlice {
  graphMode: GraphModeState;
  graphRefreshTrigger: number;
  setGraphCenterEntity: (entityId: string | null) => void;
  setGraphSelectedNode: (nodeId: string | null) => void;
  openGraphSearch: () => void;
  closeGraphSearch: () => void;
  toggleGraphFilter: () => void;
  openNodeDetail: (
    nodeId: string,
    nodeLabel?: string | null,
    nodeEntityType?: string | null
  ) => void;
  closeNodeDetail: () => void;
  closeAllGraphOverlays: () => void;
  setGraphDegrees: (degrees: number) => void;
  setGraphRelations: (relations: string[]) => void;
  setGraphTags: (tags: string[]) => void;
  setGraphViewMode: (mode: GraphViewMode) => void;
  setMinSeedConnections: (min: number) => void;
  setGraphStats: (stats: GraphStats) => void;
  triggerGraphRefresh: () => void;
}

export interface DrawerSlice {
  drawerOpen: boolean;
  selectedEntityId: string | null;
  toggleDrawer: (entityId?: string) => void;
  closeDrawer: () => void;
}

export interface SidebarSlice {
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
  toggleDetailsSidebar: () => void;
  toggleEnhancementSidebar: () => void;
  toggleAiSidebar: () => void;
  toggleAiAssistant: () => void;
}

export interface ModalSlice {
  // Global Add Contact modal
  showGlobalAddModal: boolean;
  globalAddModalInitialData: Record<string, any>;
  submittingContact: boolean;
  // Global Add Company modal
  showGlobalAddCompanyModal: boolean;
  globalAddCompanyModalInitialData: Record<string, any>;
  // Confirmation modal
  confirmationModalOpen: boolean;
  confirmationModalLoading: boolean;
  confirmationOptions: ConfirmationOptions | null;

  setShowGlobalAddModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;
  setSubmittingContact: (submitting: boolean) => void;
  setShowGlobalAddCompanyModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;
  openConfirmation: (options: ConfirmationOptions) => void;
  closeConfirmation: () => void;
  setConfirmationLoading: (loading: boolean) => void;
  handleConfirm: () => Promise<void>;
}

export interface LoadingSlice {
  globalLoading: boolean;
  loadingMessage: string | null;
  setGlobalLoading: (loading: boolean, message?: string | null) => void;
}

export interface PaginationSlice {
  paginationState: {
    contacts: TablePaginationState;
    companies: TablePaginationState;
  };
  setPaginationFor: (
    table: PaginationTable,
    state: TablePaginationState
  ) => void;
  resetPaginationFor: (table: PaginationTable) => void;
}

/**
 * The complete UI store — the intersection of every slice. All slice creators
 * are typed over this so cross-slice reads/writes via `get()` type-check.
 */
export type UIStore = ViewModeSlice &
  GraphSlice &
  DrawerSlice &
  SidebarSlice &
  ModalSlice &
  LoadingSlice &
  PaginationSlice;

/**
 * Shared `StateCreator` shape for a slice. The devtools mutator tuple enables
 * the `set(partial, replace, actionName)` signature used throughout.
 */
export type UISliceCreator<TSlice> = StateCreator<
  UIStore,
  [['zustand/devtools', never]],
  [],
  TSlice
>;
