/**
 * UI Store - Zustand store for UI state management
 *
 * Manages:
 * - Sidebar states (details, enhancement, AI, AI assistant)
 * - Drawer state (entity detail panel)
 * - AI Assistant panel width
 * - Global modals (add contact, confirmation)
 * - Global loading state
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

// =============================================================================
// Types
// =============================================================================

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
  // Drawer state (entity detail panel)
  drawerOpen: boolean;
  selectedEntityId: string | null;

  // Sidebar panel states
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  aiAssistantWidth: number;

  // Global Add Contact modal
  showGlobalAddModal: boolean;
  submittingContact: boolean;

  // Confirmation modal state
  confirmationModalOpen: boolean;
  confirmationModalLoading: boolean;
  confirmationOptions: ConfirmationOptions | null;

  // Global loading state
  globalLoading: boolean;
  loadingMessage: string | null;
}

interface UIActions {
  // Drawer actions
  toggleDrawer: (entityId?: string) => void;
  closeDrawer: () => void;

  // Sidebar actions
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
  setAiAssistantWidth: (width: number) => void;
  toggleDetailsSidebar: () => void;
  toggleEnhancementSidebar: () => void;
  toggleAiSidebar: () => void;
  toggleAiAssistant: () => void;

  // Global Add Contact modal actions
  setShowGlobalAddModal: (show: boolean) => void;
  setSubmittingContact: (submitting: boolean) => void;

  // Confirmation modal actions
  openConfirmation: (options: ConfirmationOptions) => void;
  closeConfirmation: () => void;
  setConfirmationLoading: (loading: boolean) => void;
  handleConfirm: () => Promise<void>;

  // Global loading actions
  setGlobalLoading: (loading: boolean, message?: string | null) => void;
}

export type UIStore = UIState & UIActions;

// =============================================================================
// Initial State
// =============================================================================

const initialState: UIState = {
  // Drawer
  drawerOpen: false,
  selectedEntityId: null,

  // Sidebar panels
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiSidebarOpen: false,
  aiAssistantOpen: false,
  aiAssistantWidth: 384,

  // Global Add Contact modal
  showGlobalAddModal: false,
  submittingContact: false,

  // Confirmation modal
  confirmationModalOpen: false,
  confirmationModalLoading: false,
  confirmationOptions: null,

  // Global loading
  globalLoading: false,
  loadingMessage: null,
};

// =============================================================================
// Store
// =============================================================================

export const useUIStore = create<UIStore>()(
  devtools(
    (set, get) => ({
      ...initialState,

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
        set({ enhancementSidebarOpen: open }, false, 'setEnhancementSidebarOpen'),

      setAiSidebarOpen: (open) =>
        set({ aiSidebarOpen: open }, false, 'setAiSidebarOpen'),

      setAiAssistantOpen: (open) =>
        set({ aiAssistantOpen: open }, false, 'setAiAssistantOpen'),

      setAiAssistantWidth: (width) =>
        set({ aiAssistantWidth: width }, false, 'setAiAssistantWidth'),

      toggleDetailsSidebar: () =>
        set(
          (state) => ({ detailsSidebarOpen: !state.detailsSidebarOpen }),
          false,
          'toggleDetailsSidebar'
        ),

      toggleEnhancementSidebar: () =>
        set(
          (state) => ({ enhancementSidebarOpen: !state.enhancementSidebarOpen }),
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
      setShowGlobalAddModal: (show) =>
        set({ showGlobalAddModal: show }, false, 'setShowGlobalAddModal'),

      setSubmittingContact: (submitting) =>
        set({ submittingContact: submitting }, false, 'setSubmittingContact'),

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
        set({ confirmationModalLoading: loading }, false, 'setConfirmationLoading'),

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
          set({ confirmationModalLoading: false }, false, 'handleConfirm:error');
        }
      },

      // Global loading actions
      setGlobalLoading: (loading, message = null) =>
        set(
          { globalLoading: loading, loadingMessage: message },
          false,
          'setGlobalLoading'
        ),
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
});
