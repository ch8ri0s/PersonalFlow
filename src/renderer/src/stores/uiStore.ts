// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Store - Zustand store for UI state management
 *
 * Manages:
 * - View mode (classic / graph)
 * - Sidebar states (details, enhancement, AI, AI assistant)
 * - Drawer state (entity detail panel)
 * - AI Assistant panel
 * - Global modals (add contact, confirmation)
 * - Global loading state
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { z } from 'zod';

// =============================================================================
// Types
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
  /** Minimum seed-to-seed connections required to display a node in the seed view.
   * 0 = show all (orphans included), 1 = at least 1 connection, 2 = at least 2 */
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

interface UIState {
  // View mode (classic / graph)
  viewMode: ViewMode;
  lastClassicRoute: string;
  graphMode: GraphModeState;

  // Drawer state (entity detail panel)
  drawerOpen: boolean;
  selectedEntityId: string | null;

  // Sidebar panel states
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;

  // Global Add Contact modal
  showGlobalAddModal: boolean;
  globalAddModalInitialData: Record<string, any>;
  submittingContact: boolean;

  // Global Add Company modal
  showGlobalAddCompanyModal: boolean;
  globalAddCompanyModalInitialData: Record<string, any>;

  // Confirmation modal state
  confirmationModalOpen: boolean;
  confirmationModalLoading: boolean;
  confirmationOptions: ConfirmationOptions | null;

  // Global loading state
  globalLoading: boolean;
  loadingMessage: string | null;

  // Graph refresh trigger (incremented to force re-fetch)
  graphRefreshTrigger: number;

  // Pagination state per table (persists across route changes)
  paginationState: {
    contacts: TablePaginationState;
    companies: TablePaginationState;
  };
}

interface UIActions {
  // View mode actions
  setViewMode: (mode: ViewMode) => void;
  switchToGraph: (currentRoute: string) => void;
  switchToClassic: () => string;
  setGraphCenterEntity: (entityId: string | null) => void;
  setGraphSelectedNode: (nodeId: string | null) => void;
  openGraphSearch: () => void;
  closeGraphSearch: () => void;
  toggleGraphFilter: () => void;
  openNodeDetail: (
    nodeId: string,
    nodeLabel?: string,
    nodeEntityType?: string
  ) => void;
  closeNodeDetail: () => void;
  closeAllGraphOverlays: () => void;
  setGraphDegrees: (degrees: number) => void;
  setGraphRelations: (relations: string[]) => void;
  setGraphTags: (tags: string[]) => void;
  setGraphViewMode: (mode: GraphViewMode) => void;
  setMinSeedConnections: (min: number) => void;
  setGraphStats: (stats: GraphStats) => void;

  // Drawer actions
  toggleDrawer: (entityId?: string) => void;
  closeDrawer: () => void;

  // Sidebar actions
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
  toggleDetailsSidebar: () => void;
  toggleEnhancementSidebar: () => void;
  toggleAiSidebar: () => void;
  toggleAiAssistant: () => void;

  // Global Add Contact modal actions
  setShowGlobalAddModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;
  setSubmittingContact: (submitting: boolean) => void;

  // Global Add Company modal actions
  setShowGlobalAddCompanyModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;

  // Confirmation modal actions
  openConfirmation: (options: ConfirmationOptions) => void;
  closeConfirmation: () => void;
  setConfirmationLoading: (loading: boolean) => void;
  handleConfirm: () => Promise<void>;

  // Global loading actions
  setGlobalLoading: (loading: boolean, message?: string | null) => void;

  // Graph refresh
  triggerGraphRefresh: () => void;

  // Pagination actions
  setPaginationFor: (
    table: 'contacts' | 'companies',
    state: TablePaginationState
  ) => void;
  resetPaginationFor: (table: 'contacts' | 'companies') => void;
}

export type UIStore = UIState & UIActions;

// =============================================================================
// Initial State
// =============================================================================

const initialGraphMode: GraphModeState = {
  centerEntityId: null,
  selectedNodeId: null,
  selectedNodeLabel: null,
  selectedNodeEntityType: null,
  zoom: 1,
  searchOverlayOpen: false,
  filterPanelOpen: false,
  nodeDetailOpen: false,
  degrees: 2,
  graphViewMode: 'allRelationships',
  minSeedConnections: 2,
  selectedRelations: [],
  selectedTags: [],
  graphStats: {
    nodeCount: 0,
    edgeCount: 0,
    entityTypeCounts: {},
    availableTags: [],
  },
};

const getInitialViewMode = (): ViewMode => {
  try {
    const stored = localStorage.getItem('viewMode');
    if (stored === 'classic' || stored === 'graph') return stored;
  } catch {
    // localStorage may be unavailable
  }
  return 'classic';
};

const defaultPaginationState = {
  contacts: { pageIndex: 0, pageSize: 20, sort: null as PaginationSort },
  companies: { pageIndex: 0, pageSize: 20, sort: null as PaginationSort },
};

export const paginationStateSchema = z.object({
  pageIndex: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(5).max(100).default(20),
  sort: z
    .union([
      z.object({
        field: z.string(),
        direction: z.enum(['asc', 'desc']),
      }),
      z.null(),
    ])
    .default(null),
});

export const storedPaginationSchema = z.object({
  contacts: paginationStateSchema.optional(),
  companies: paginationStateSchema.optional(),
});

const getInitialPaginationState = () => {
  try {
    const stored = localStorage.getItem('paginationState');
    if (stored) {
      const parsed = storedPaginationSchema.safeParse(JSON.parse(stored));
      if (parsed.success) {
        return {
          contacts: {
            ...defaultPaginationState.contacts,
            ...parsed.data.contacts,
          },
          companies: {
            ...defaultPaginationState.companies,
            ...parsed.data.companies,
          },
        };
      }
    }
  } catch {
    // localStorage may be unavailable or corrupted
  }
  return defaultPaginationState;
};

const initialState: UIState = {
  // View mode
  viewMode: getInitialViewMode(),
  lastClassicRoute: '/contacts',
  graphMode: initialGraphMode,

  // Drawer
  drawerOpen: false,
  selectedEntityId: null,

  // Sidebar panels
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiSidebarOpen: false,
  aiAssistantOpen: false,

  // Global Add Contact modal
  showGlobalAddModal: false,
  globalAddModalInitialData: {},
  submittingContact: false,

  // Global Add Company modal
  showGlobalAddCompanyModal: false,
  globalAddCompanyModalInitialData: {},

  // Confirmation modal
  confirmationModalOpen: false,
  confirmationModalLoading: false,
  confirmationOptions: null,

  // Global loading
  globalLoading: false,
  loadingMessage: null,

  // Graph refresh
  graphRefreshTrigger: 0,

  // Pagination
  paginationState: getInitialPaginationState(),
};

// =============================================================================
// Store
// =============================================================================

export const useUIStore = create<UIStore>()(
  devtools(
    (set, get) => ({
      ...initialState,

      // View mode actions
      setViewMode: (mode: ViewMode) => {
        try {
          localStorage.setItem('viewMode', mode);
        } catch {
          // localStorage may be unavailable
        }
        set({ viewMode: mode }, false, 'setViewMode');
      },

      switchToGraph: (currentRoute: string) => {
        try {
          localStorage.setItem('viewMode', 'graph');
        } catch {
          // localStorage may be unavailable
        }
        set(
          { viewMode: 'graph', lastClassicRoute: currentRoute },
          false,
          'switchToGraph'
        );
      },

      switchToClassic: () => {
        try {
          localStorage.setItem('viewMode', 'classic');
        } catch {
          // localStorage may be unavailable
        }
        const { lastClassicRoute, graphMode } = get();
        set(
          {
            viewMode: 'classic',
            graphMode: {
              ...graphMode,
              searchOverlayOpen: false,
              filterPanelOpen: false,
              nodeDetailOpen: false,
            },
          },
          false,
          'switchToClassic'
        );

        // Reset page index (but keep sort and pageSize) for the table the user is returning to
        const resetPageIndex = (table: 'contacts' | 'companies') => {
          // eslint-disable-next-line security/detect-object-injection
          const current = get().paginationState[table];
          get().setPaginationFor(table, { ...current, pageIndex: 0 });
        };

        if (lastClassicRoute.startsWith('/contacts')) {
          resetPageIndex('contacts');
        } else if (lastClassicRoute.startsWith('/companies')) {
          resetPageIndex('companies');
        } else {
          resetPageIndex('contacts');
          resetPageIndex('companies');
        }

        return lastClassicRoute;
      },

      setGraphCenterEntity: (entityId: string | null) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, centerEntityId: entityId },
          }),
          false,
          'setGraphCenterEntity'
        ),

      setGraphSelectedNode: (nodeId: string | null) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, selectedNodeId: nodeId },
          }),
          false,
          'setGraphSelectedNode'
        ),

      openGraphSearch: () =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, searchOverlayOpen: true },
          }),
          false,
          'openGraphSearch'
        ),

      closeGraphSearch: () =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, searchOverlayOpen: false },
          }),
          false,
          'closeGraphSearch'
        ),

      toggleGraphFilter: () =>
        set(
          (state) => ({
            graphMode: {
              ...state.graphMode,
              filterPanelOpen: !state.graphMode.filterPanelOpen,
            },
          }),
          false,
          'toggleGraphFilter'
        ),

      openNodeDetail: (
        nodeId: string,
        nodeLabel?: string,
        nodeEntityType?: string
      ) =>
        set(
          (state) => ({
            graphMode: {
              ...state.graphMode,
              selectedNodeId: nodeId,
              selectedNodeLabel: nodeLabel ?? null,
              selectedNodeEntityType: nodeEntityType ?? null,
              nodeDetailOpen: true,
            },
          }),
          false,
          'openNodeDetail'
        ),

      closeNodeDetail: () =>
        set(
          (state) => ({
            graphMode: {
              ...state.graphMode,
              nodeDetailOpen: false,
              selectedNodeId: null,
              selectedNodeLabel: null,
              selectedNodeEntityType: null,
            },
          }),
          false,
          'closeNodeDetail'
        ),

      closeAllGraphOverlays: () =>
        set(
          (state) => ({
            graphMode: {
              ...state.graphMode,
              searchOverlayOpen: false,
              filterPanelOpen: false,
              nodeDetailOpen: false,
            },
          }),
          false,
          'closeAllGraphOverlays'
        ),

      setGraphDegrees: (degrees: number) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, degrees },
          }),
          false,
          'setGraphDegrees'
        ),

      setGraphRelations: (relations: string[]) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, selectedRelations: relations },
          }),
          false,
          'setGraphRelations'
        ),

      setGraphTags: (tags: string[]) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, selectedTags: tags },
          }),
          false,
          'setGraphTags'
        ),

      setGraphViewMode: (mode: GraphViewMode) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, graphViewMode: mode },
          }),
          false,
          'setGraphViewMode'
        ),

      setMinSeedConnections: (min: number) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, minSeedConnections: min },
          }),
          false,
          'setMinSeedConnections'
        ),

      setGraphStats: (stats: GraphStats) =>
        set(
          (state) => ({
            graphMode: { ...state.graphMode, graphStats: stats },
          }),
          false,
          'setGraphStats'
        ),

      // Drawer actions
      toggleDrawer: (entityId?: string) => {
        if (entityId) {
          set(
            { selectedEntityId: entityId, drawerOpen: true },
            false,
            'toggleDrawer:open'
          );
        } else {
          set(
            (state) => ({ drawerOpen: !state.drawerOpen }),
            false,
            'toggleDrawer:toggle'
          );
        }
      },

      closeDrawer: () => set({ drawerOpen: false }, false, 'closeDrawer'),

      // Sidebar actions
      setDetailsSidebarOpen: (open) =>
        set({ detailsSidebarOpen: open }, false, 'setDetailsSidebarOpen'),

      setEnhancementSidebarOpen: (open) =>
        set(
          { enhancementSidebarOpen: open },
          false,
          'setEnhancementSidebarOpen'
        ),

      setAiSidebarOpen: (open) =>
        set({ aiSidebarOpen: open }, false, 'setAiSidebarOpen'),

      setAiAssistantOpen: (open) =>
        set({ aiAssistantOpen: open }, false, 'setAiAssistantOpen'),

      toggleDetailsSidebar: () =>
        set(
          (state) => ({ detailsSidebarOpen: !state.detailsSidebarOpen }),
          false,
          'toggleDetailsSidebar'
        ),

      toggleEnhancementSidebar: () =>
        set(
          (state) => ({
            enhancementSidebarOpen: !state.enhancementSidebarOpen,
          }),
          false,
          'toggleEnhancementSidebar'
        ),

      toggleAiSidebar: () =>
        set(
          (state) => ({ aiSidebarOpen: !state.aiSidebarOpen }),
          false,
          'toggleAiSidebar'
        ),

      toggleAiAssistant: () =>
        set(
          (state) => ({ aiAssistantOpen: !state.aiAssistantOpen }),
          false,
          'toggleAiAssistant'
        ),

      // Global Add Contact modal actions
      setShowGlobalAddModal: (show, initialData = {}) =>
        set(
          { showGlobalAddModal: show, globalAddModalInitialData: initialData },
          false,
          'setShowGlobalAddModal'
        ),

      setSubmittingContact: (submitting) =>
        set({ submittingContact: submitting }, false, 'setSubmittingContact'),

      // Global Add Company modal actions
      setShowGlobalAddCompanyModal: (show, initialData = {}) =>
        set(
          {
            showGlobalAddCompanyModal: show,
            globalAddCompanyModalInitialData: initialData,
          },
          false,
          'setShowGlobalAddCompanyModal'
        ),

      // Confirmation modal actions
      openConfirmation: (options) =>
        set(
          {
            confirmationModalOpen: true,
            confirmationOptions: options,
            confirmationModalLoading: false,
          },
          false,
          'openConfirmation'
        ),

      closeConfirmation: () => {
        const { confirmationModalLoading, confirmationOptions } = get();
        if (!confirmationModalLoading) {
          confirmationOptions?.onCancel?.();
          set(
            {
              confirmationModalOpen: false,
              confirmationOptions: null,
            },
            false,
            'closeConfirmation'
          );
        }
      },

      setConfirmationLoading: (loading) =>
        set(
          { confirmationModalLoading: loading },
          false,
          'setConfirmationLoading'
        ),

      handleConfirm: async () => {
        const { confirmationOptions } = get();
        if (!confirmationOptions) return;

        try {
          set({ confirmationModalLoading: true }, false, 'handleConfirm:start');
          await confirmationOptions.onConfirm();
          set(
            {
              confirmationModalOpen: false,
              confirmationOptions: null,
              confirmationModalLoading: false,
            },
            false,
            'handleConfirm:success'
          );
        } catch {
          // Keep modal open on error
          set(
            { confirmationModalLoading: false },
            false,
            'handleConfirm:error'
          );
        }
      },

      // Global loading actions
      setGlobalLoading: (loading, message = null) =>
        set(
          { globalLoading: loading, loadingMessage: message },
          false,
          'setGlobalLoading'
        ),

      // Graph refresh
      triggerGraphRefresh: () =>
        set(
          (state) => ({ graphRefreshTrigger: state.graphRefreshTrigger + 1 }),
          false,
          'triggerGraphRefresh'
        ),

      // Pagination actions
      setPaginationFor: (table, paginationUpdate) => {
        set(
          (state) => {
            const newPaginationState = {
              contacts:
                table === 'contacts'
                  ? paginationUpdate
                  : state.paginationState.contacts,
              companies:
                table === 'companies'
                  ? paginationUpdate
                  : state.paginationState.companies,
            };
            try {
              localStorage.setItem(
                'paginationState',
                JSON.stringify(newPaginationState)
              );
            } catch {
              // localStorage may be unavailable
            }
            return { paginationState: newPaginationState };
          },
          false,
          'setPaginationFor'
        );
      },

      resetPaginationFor: (table) => {
        set(
          (state) => {
            const current =
              table === 'contacts'
                ? state.paginationState.contacts
                : state.paginationState.companies;
            const reset = {
              pageIndex: 0,
              pageSize: current.pageSize,
              sort: null as PaginationSort,
            };
            const newPaginationState = {
              contacts:
                table === 'contacts' ? reset : state.paginationState.contacts,
              companies:
                table === 'companies' ? reset : state.paginationState.companies,
            };
            try {
              localStorage.setItem(
                'paginationState',
                JSON.stringify(newPaginationState)
              );
            } catch {
              // localStorage may be unavailable
            }
            return { paginationState: newPaginationState };
          },
          false,
          'resetPaginationFor'
        );
      },
    }),
    { name: 'ui-store' }
  )
);

// =============================================================================
// Selectors (for performance optimization)
// =============================================================================

export const selectSidebars = (state: UIStore) => ({
  details: state.detailsSidebarOpen,
  enhancement: state.enhancementSidebarOpen,
  ai: state.aiSidebarOpen,
  aiAssistant: state.aiAssistantOpen,
});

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
