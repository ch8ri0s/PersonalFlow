/**
 * UI Store Tests
 *
 * Comprehensive unit tests for the Zustand UI Store covering:
 * - Drawer state management
 * - Sidebar panel states
 * - AI Assistant panel state
 * - Global Add Contact modal state
 * - Confirmation modal state
 * - Global loading state
 * - Selectors
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from '@testing-library/react';
import {
  useUIStore,
  selectSidebars,
  selectConfirmationModal,
  selectGlobalLoading,
  selectDrawer,
  selectGlobalAddModal,
  selectGlobalAddCompanyModal,
  selectGraphMode,
  selectViewMode,
  type ConfirmationOptions,
} from '../../../src/renderer/src/stores/uiStore';

describe('uiStore', () => {
  // Reset store before each test
  beforeEach(() => {
    // Reset to initial state
    useUIStore.setState({
      drawerOpen: false,
      selectedEntityId: null,
      detailsSidebarOpen: false,
      enhancementSidebarOpen: false,
      aiSidebarOpen: false,
      aiAssistantOpen: false,
      aiAssistantWidth: 384,
      showGlobalAddModal: false,
      globalAddModalInitialData: {},
      submittingContact: false,
      showGlobalAddCompanyModal: false,
      globalAddCompanyModalInitialData: {},
      confirmationModalOpen: false,
      confirmationModalLoading: false,
      confirmationOptions: null,
      globalLoading: false,
      loadingMessage: null,
      graphMode: {
        centerEntityId: null,
        selectedNodeId: null,
        zoom: 1,
        searchOverlayOpen: false,
        filterPanelOpen: false,
        nodeDetailOpen: false,
        degrees: 2,
        graphViewMode: 'workRelationships' as const,
        selectedRelations: [],
        selectedTags: [],
        graphStats: {
          nodeCount: 0,
          edgeCount: 0,
          entityTypeCounts: {},
          availableTags: [],
        },
      },
    });
  });

  // ===========================================================================
  // Initial State Tests
  // ===========================================================================
  describe('Initial State', () => {
    it('should have correct initial drawer state', () => {
      const state = useUIStore.getState();
      expect(state.drawerOpen).toBe(false);
      expect(state.selectedEntityId).toBeNull();
    });

    it('should have correct initial sidebar panel states', () => {
      const state = useUIStore.getState();
      expect(state.detailsSidebarOpen).toBe(false);
      expect(state.enhancementSidebarOpen).toBe(false);
      expect(state.aiSidebarOpen).toBe(false);
      expect(state.aiAssistantOpen).toBe(false);
      expect(state.aiAssistantWidth).toBe(384);
    });

    it('should have correct initial modal states', () => {
      const state = useUIStore.getState();
      expect(state.showGlobalAddModal).toBe(false);
      expect(state.submittingContact).toBe(false);
      expect(state.confirmationModalOpen).toBe(false);
      expect(state.confirmationModalLoading).toBe(false);
      expect(state.confirmationOptions).toBeNull();
    });

    it('should have correct initial loading state', () => {
      const state = useUIStore.getState();
      expect(state.globalLoading).toBe(false);
      expect(state.loadingMessage).toBeNull();
    });
  });

  // ===========================================================================
  // Drawer Actions Tests
  // ===========================================================================
  describe('Drawer Actions', () => {
    describe('toggleDrawer', () => {
      it('should open drawer with entity ID when provided', () => {
        const { toggleDrawer } = useUIStore.getState();

        act(() => {
          toggleDrawer('entity-123');
        });

        const state = useUIStore.getState();
        expect(state.drawerOpen).toBe(true);
        expect(state.selectedEntityId).toBe('entity-123');
      });

      it('should toggle drawer state when no entity ID provided', () => {
        const { toggleDrawer } = useUIStore.getState();

        // First toggle - opens
        act(() => {
          toggleDrawer();
        });
        expect(useUIStore.getState().drawerOpen).toBe(true);

        // Second toggle - closes
        act(() => {
          toggleDrawer();
        });
        expect(useUIStore.getState().drawerOpen).toBe(false);
      });

      it('should update entity ID when opening with different entity', () => {
        const { toggleDrawer } = useUIStore.getState();

        act(() => {
          toggleDrawer('entity-1');
        });
        expect(useUIStore.getState().selectedEntityId).toBe('entity-1');

        act(() => {
          toggleDrawer('entity-2');
        });
        expect(useUIStore.getState().selectedEntityId).toBe('entity-2');
        expect(useUIStore.getState().drawerOpen).toBe(true);
      });
    });

    describe('closeDrawer', () => {
      it('should close the drawer', () => {
        // Open drawer first
        act(() => {
          useUIStore.getState().toggleDrawer('entity-123');
        });
        expect(useUIStore.getState().drawerOpen).toBe(true);

        // Close drawer
        act(() => {
          useUIStore.getState().closeDrawer();
        });
        expect(useUIStore.getState().drawerOpen).toBe(false);
      });

      it('should be idempotent when already closed', () => {
        expect(useUIStore.getState().drawerOpen).toBe(false);

        act(() => {
          useUIStore.getState().closeDrawer();
        });
        expect(useUIStore.getState().drawerOpen).toBe(false);
      });
    });
  });

  // ===========================================================================
  // Sidebar Panel Actions Tests
  // ===========================================================================
  describe('Sidebar Panel Actions', () => {
    describe('setDetailsSidebarOpen', () => {
      it('should set details sidebar to open', () => {
        act(() => {
          useUIStore.getState().setDetailsSidebarOpen(true);
        });
        expect(useUIStore.getState().detailsSidebarOpen).toBe(true);
      });

      it('should set details sidebar to closed', () => {
        // Open first
        act(() => {
          useUIStore.getState().setDetailsSidebarOpen(true);
        });
        // Close
        act(() => {
          useUIStore.getState().setDetailsSidebarOpen(false);
        });
        expect(useUIStore.getState().detailsSidebarOpen).toBe(false);
      });
    });

    describe('setEnhancementSidebarOpen', () => {
      it('should set enhancement sidebar to open', () => {
        act(() => {
          useUIStore.getState().setEnhancementSidebarOpen(true);
        });
        expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);
      });

      it('should set enhancement sidebar to closed', () => {
        act(() => {
          useUIStore.getState().setEnhancementSidebarOpen(true);
        });
        act(() => {
          useUIStore.getState().setEnhancementSidebarOpen(false);
        });
        expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
      });
    });

    describe('setAiSidebarOpen', () => {
      it('should set AI sidebar to open', () => {
        act(() => {
          useUIStore.getState().setAiSidebarOpen(true);
        });
        expect(useUIStore.getState().aiSidebarOpen).toBe(true);
      });

      it('should set AI sidebar to closed', () => {
        act(() => {
          useUIStore.getState().setAiSidebarOpen(true);
        });
        act(() => {
          useUIStore.getState().setAiSidebarOpen(false);
        });
        expect(useUIStore.getState().aiSidebarOpen).toBe(false);
      });
    });

    describe('setAiAssistantOpen', () => {
      it('should set AI assistant to open', () => {
        act(() => {
          useUIStore.getState().setAiAssistantOpen(true);
        });
        expect(useUIStore.getState().aiAssistantOpen).toBe(true);
      });

      it('should set AI assistant to closed', () => {
        act(() => {
          useUIStore.getState().setAiAssistantOpen(true);
        });
        act(() => {
          useUIStore.getState().setAiAssistantOpen(false);
        });
        expect(useUIStore.getState().aiAssistantOpen).toBe(false);
      });
    });

    describe('setAiAssistantWidth', () => {
      it('should update AI assistant width', () => {
        act(() => {
          useUIStore.getState().setAiAssistantWidth(500);
        });
        expect(useUIStore.getState().aiAssistantWidth).toBe(500);
      });

      it('should handle minimum width', () => {
        act(() => {
          useUIStore.getState().setAiAssistantWidth(200);
        });
        expect(useUIStore.getState().aiAssistantWidth).toBe(200);
      });

      it('should handle maximum width', () => {
        act(() => {
          useUIStore.getState().setAiAssistantWidth(1000);
        });
        expect(useUIStore.getState().aiAssistantWidth).toBe(1000);
      });
    });

    describe('toggle actions', () => {
      it('should toggle details sidebar', () => {
        expect(useUIStore.getState().detailsSidebarOpen).toBe(false);

        act(() => {
          useUIStore.getState().toggleDetailsSidebar();
        });
        expect(useUIStore.getState().detailsSidebarOpen).toBe(true);

        act(() => {
          useUIStore.getState().toggleDetailsSidebar();
        });
        expect(useUIStore.getState().detailsSidebarOpen).toBe(false);
      });

      it('should toggle enhancement sidebar', () => {
        expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);

        act(() => {
          useUIStore.getState().toggleEnhancementSidebar();
        });
        expect(useUIStore.getState().enhancementSidebarOpen).toBe(true);

        act(() => {
          useUIStore.getState().toggleEnhancementSidebar();
        });
        expect(useUIStore.getState().enhancementSidebarOpen).toBe(false);
      });

      it('should toggle AI sidebar', () => {
        expect(useUIStore.getState().aiSidebarOpen).toBe(false);

        act(() => {
          useUIStore.getState().toggleAiSidebar();
        });
        expect(useUIStore.getState().aiSidebarOpen).toBe(true);

        act(() => {
          useUIStore.getState().toggleAiSidebar();
        });
        expect(useUIStore.getState().aiSidebarOpen).toBe(false);
      });

      it('should toggle AI assistant', () => {
        expect(useUIStore.getState().aiAssistantOpen).toBe(false);

        act(() => {
          useUIStore.getState().toggleAiAssistant();
        });
        expect(useUIStore.getState().aiAssistantOpen).toBe(true);

        act(() => {
          useUIStore.getState().toggleAiAssistant();
        });
        expect(useUIStore.getState().aiAssistantOpen).toBe(false);
      });
    });

    describe('multiple sidebars can be open simultaneously', () => {
      it('should allow multiple sidebars open at once', () => {
        act(() => {
          useUIStore.getState().setDetailsSidebarOpen(true);
          useUIStore.getState().setEnhancementSidebarOpen(true);
          useUIStore.getState().setAiAssistantOpen(true);
        });

        const state = useUIStore.getState();
        expect(state.detailsSidebarOpen).toBe(true);
        expect(state.enhancementSidebarOpen).toBe(true);
        expect(state.aiAssistantOpen).toBe(true);
      });
    });
  });

  // ===========================================================================
  // Global Add Contact Modal Actions Tests
  // ===========================================================================
  describe('Global Add Contact Modal Actions', () => {
    describe('setShowGlobalAddModal', () => {
      it('should show global add modal', () => {
        act(() => {
          useUIStore.getState().setShowGlobalAddModal(true);
        });
        expect(useUIStore.getState().showGlobalAddModal).toBe(true);
      });

      it('should hide global add modal', () => {
        act(() => {
          useUIStore.getState().setShowGlobalAddModal(true);
        });
        act(() => {
          useUIStore.getState().setShowGlobalAddModal(false);
        });
        expect(useUIStore.getState().showGlobalAddModal).toBe(false);
      });
    });

    describe('setSubmittingContact', () => {
      it('should set submitting contact state', () => {
        act(() => {
          useUIStore.getState().setSubmittingContact(true);
        });
        expect(useUIStore.getState().submittingContact).toBe(true);
      });

      it('should unset submitting contact state', () => {
        act(() => {
          useUIStore.getState().setSubmittingContact(true);
        });
        act(() => {
          useUIStore.getState().setSubmittingContact(false);
        });
        expect(useUIStore.getState().submittingContact).toBe(false);
      });
    });
  });

  // ===========================================================================
  // Confirmation Modal Actions Tests
  // ===========================================================================
  describe('Confirmation Modal Actions', () => {
    const mockOnConfirm = vi.fn();
    const mockOnCancel = vi.fn();

    const mockOptions: ConfirmationOptions = {
      title: 'Delete Contact',
      message: 'Are you sure you want to delete this contact?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'danger',
      onConfirm: mockOnConfirm,
      onCancel: mockOnCancel,
    };

    beforeEach(() => {
      mockOnConfirm.mockClear();
      mockOnCancel.mockClear();
    });

    describe('openConfirmation', () => {
      it('should open confirmation modal with options', () => {
        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
        });

        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(true);
        expect(state.confirmationModalLoading).toBe(false);
        expect(state.confirmationOptions).toEqual(mockOptions);
      });

      it('should handle minimal options', () => {
        const minimalOptions: ConfirmationOptions = {
          title: 'Confirm',
          message: 'Are you sure?',
          onConfirm: mockOnConfirm,
        };

        act(() => {
          useUIStore.getState().openConfirmation(minimalOptions);
        });

        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(true);
        expect(state.confirmationOptions?.title).toBe('Confirm');
        expect(state.confirmationOptions?.confirmText).toBeUndefined();
        expect(state.confirmationOptions?.variant).toBeUndefined();
      });

      it('should support different variants', () => {
        const variants: Array<'danger' | 'warning' | 'info'> = [
          'danger',
          'warning',
          'info',
        ];

        variants.forEach((variant) => {
          act(() => {
            useUIStore.getState().openConfirmation({
              ...mockOptions,
              variant,
            });
          });
          expect(useUIStore.getState().confirmationOptions?.variant).toBe(
            variant
          );
        });
      });
    });

    describe('closeConfirmation', () => {
      it('should close confirmation modal and call onCancel', () => {
        // Open first
        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
        });

        // Close
        act(() => {
          useUIStore.getState().closeConfirmation();
        });

        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(false);
        expect(state.confirmationOptions).toBeNull();
        expect(mockOnCancel).toHaveBeenCalledTimes(1);
      });

      it('should not close if modal is loading', () => {
        // Open and set loading
        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
          useUIStore.getState().setConfirmationLoading(true);
        });

        // Try to close
        act(() => {
          useUIStore.getState().closeConfirmation();
        });

        // Should still be open
        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(true);
        expect(mockOnCancel).not.toHaveBeenCalled();
      });

      it('should handle close without onCancel callback', () => {
        const optionsWithoutCancel: ConfirmationOptions = {
          title: 'Confirm',
          message: 'Are you sure?',
          onConfirm: mockOnConfirm,
        };

        act(() => {
          useUIStore.getState().openConfirmation(optionsWithoutCancel);
        });

        // Should not throw
        expect(() => {
          act(() => {
            useUIStore.getState().closeConfirmation();
          });
        }).not.toThrow();

        expect(useUIStore.getState().confirmationModalOpen).toBe(false);
      });
    });

    describe('setConfirmationLoading', () => {
      it('should set loading state', () => {
        act(() => {
          useUIStore.getState().setConfirmationLoading(true);
        });
        expect(useUIStore.getState().confirmationModalLoading).toBe(true);

        act(() => {
          useUIStore.getState().setConfirmationLoading(false);
        });
        expect(useUIStore.getState().confirmationModalLoading).toBe(false);
      });
    });

    describe('handleConfirm', () => {
      it('should call onConfirm and close modal on success', async () => {
        mockOnConfirm.mockResolvedValue(undefined);

        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
        });

        await act(async () => {
          await useUIStore.getState().handleConfirm();
        });

        expect(mockOnConfirm).toHaveBeenCalledTimes(1);
        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(false);
        expect(state.confirmationOptions).toBeNull();
        expect(state.confirmationModalLoading).toBe(false);
      });

      it('should set loading state during confirmation', async () => {
        let resolvePromise: () => void;
        const slowConfirm = new Promise<void>((resolve) => {
          resolvePromise = resolve;
        });
        mockOnConfirm.mockReturnValue(slowConfirm);

        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
        });

        // Start confirmation without waiting
        const confirmPromise = act(async () => {
          const promise = useUIStore.getState().handleConfirm();
          // Check loading state is true during execution
          expect(useUIStore.getState().confirmationModalLoading).toBe(true);
          return promise;
        });

        // Resolve the promise
        await act(async () => {
          resolvePromise!();
          await confirmPromise;
        });

        expect(useUIStore.getState().confirmationModalLoading).toBe(false);
      });

      it('should keep modal open on error', async () => {
        const error = new Error('Confirmation failed');
        mockOnConfirm.mockRejectedValue(error);

        act(() => {
          useUIStore.getState().openConfirmation(mockOptions);
        });

        await act(async () => {
          await useUIStore.getState().handleConfirm();
        });

        const state = useUIStore.getState();
        expect(state.confirmationModalOpen).toBe(true);
        expect(state.confirmationModalLoading).toBe(false);
        expect(state.confirmationOptions).not.toBeNull();
      });

      it('should do nothing if no confirmation options', async () => {
        await act(async () => {
          await useUIStore.getState().handleConfirm();
        });

        // Should not throw and state should remain initial
        expect(useUIStore.getState().confirmationModalOpen).toBe(false);
      });

      it('should handle synchronous onConfirm', async () => {
        const syncConfirm = vi.fn();

        act(() => {
          useUIStore.getState().openConfirmation({
            ...mockOptions,
            onConfirm: syncConfirm,
          });
        });

        await act(async () => {
          await useUIStore.getState().handleConfirm();
        });

        expect(syncConfirm).toHaveBeenCalledTimes(1);
        expect(useUIStore.getState().confirmationModalOpen).toBe(false);
      });
    });
  });

  // ===========================================================================
  // Global Loading Actions Tests
  // ===========================================================================
  describe('Global Loading Actions', () => {
    describe('setGlobalLoading', () => {
      it('should set global loading without message', () => {
        act(() => {
          useUIStore.getState().setGlobalLoading(true);
        });

        const state = useUIStore.getState();
        expect(state.globalLoading).toBe(true);
        expect(state.loadingMessage).toBeNull();
      });

      it('should set global loading with message', () => {
        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Loading contacts...');
        });

        const state = useUIStore.getState();
        expect(state.globalLoading).toBe(true);
        expect(state.loadingMessage).toBe('Loading contacts...');
      });

      it('should clear loading and message', () => {
        // Set loading with message
        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Loading...');
        });

        // Clear
        act(() => {
          useUIStore.getState().setGlobalLoading(false);
        });

        const state = useUIStore.getState();
        expect(state.globalLoading).toBe(false);
        expect(state.loadingMessage).toBeNull();
      });

      it('should update message while loading', () => {
        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Step 1...');
        });
        expect(useUIStore.getState().loadingMessage).toBe('Step 1...');

        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Step 2...');
        });
        expect(useUIStore.getState().loadingMessage).toBe('Step 2...');

        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Step 3...');
        });
        expect(useUIStore.getState().loadingMessage).toBe('Step 3...');
      });
    });
  });

  // ===========================================================================
  // Selectors Tests
  // ===========================================================================
  describe('Selectors', () => {
    describe('selectSidebars', () => {
      it('should return sidebar states in correct format', () => {
        act(() => {
          useUIStore.getState().setDetailsSidebarOpen(true);
          useUIStore.getState().setAiAssistantOpen(true);
        });

        const sidebars = selectSidebars(useUIStore.getState());
        expect(sidebars).toEqual({
          details: true,
          enhancement: false,
          ai: false,
          aiAssistant: true,
        });
      });

      it('should return all false when no sidebars open', () => {
        const sidebars = selectSidebars(useUIStore.getState());
        expect(sidebars).toEqual({
          details: false,
          enhancement: false,
          ai: false,
          aiAssistant: false,
        });
      });
    });

    describe('selectConfirmationModal', () => {
      it('should return confirmation modal state', () => {
        const options: ConfirmationOptions = {
          title: 'Test',
          message: 'Test message',
          onConfirm: vi.fn(),
        };

        act(() => {
          useUIStore.getState().openConfirmation(options);
          useUIStore.getState().setConfirmationLoading(true);
        });

        const modal = selectConfirmationModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: true,
          isLoading: true,
          options: options,
        });
      });

      it('should return closed state correctly', () => {
        const modal = selectConfirmationModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: false,
          isLoading: false,
          options: null,
        });
      });
    });

    describe('selectGlobalLoading', () => {
      it('should return loading state with message', () => {
        act(() => {
          useUIStore.getState().setGlobalLoading(true, 'Processing...');
        });

        const loading = selectGlobalLoading(useUIStore.getState());
        expect(loading).toEqual({
          loading: true,
          message: 'Processing...',
        });
      });

      it('should return not loading state', () => {
        const loading = selectGlobalLoading(useUIStore.getState());
        expect(loading).toEqual({
          loading: false,
          message: null,
        });
      });
    });

    describe('selectDrawer', () => {
      it('should return drawer state with entity ID', () => {
        act(() => {
          useUIStore.getState().toggleDrawer('entity-456');
        });

        const drawer = selectDrawer(useUIStore.getState());
        expect(drawer).toEqual({
          isOpen: true,
          entityId: 'entity-456',
        });
      });

      it('should return closed drawer state', () => {
        const drawer = selectDrawer(useUIStore.getState());
        expect(drawer).toEqual({
          isOpen: false,
          entityId: null,
        });
      });
    });

    describe('selectGlobalAddModal', () => {
      it('should return modal state when open and submitting', () => {
        act(() => {
          useUIStore.getState().setShowGlobalAddModal(true);
          useUIStore.getState().setSubmittingContact(true);
        });

        const modal = selectGlobalAddModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: true,
          isSubmitting: true,
          initialData: {},
        });
      });

      it('should return closed modal state', () => {
        const modal = selectGlobalAddModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: false,
          isSubmitting: false,
          initialData: {},
        });
      });
    });

    describe('selectGlobalAddCompanyModal', () => {
      it('should return open modal state with initial data', () => {
        act(() => {
          useUIStore
            .getState()
            .setShowGlobalAddCompanyModal(true, { name: 'Acme' });
        });

        const modal = selectGlobalAddCompanyModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: true,
          initialData: { name: 'Acme' },
        });
      });

      it('should return closed modal state', () => {
        const modal = selectGlobalAddCompanyModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: false,
          initialData: {},
        });
      });

      it('should close company modal and clear initial data', () => {
        act(() => {
          useUIStore
            .getState()
            .setShowGlobalAddCompanyModal(true, { name: 'Test' });
        });

        expect(useUIStore.getState().showGlobalAddCompanyModal).toBe(true);

        act(() => {
          useUIStore.getState().setShowGlobalAddCompanyModal(false);
        });

        const modal = selectGlobalAddCompanyModal(useUIStore.getState());
        expect(modal).toEqual({
          isOpen: false,
          initialData: {},
        });
      });
    });
  });

  // ===========================================================================
  // Integration Tests - Complex Workflows
  // ===========================================================================
  describe('Integration Tests - Complex Workflows', () => {
    it('should handle typical contact deletion workflow', async () => {
      const deleteContact = vi.fn().mockResolvedValue(undefined);

      // 1. User clicks delete button - show confirmation
      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Delete Contact',
          message: 'Are you sure?',
          variant: 'danger',
          onConfirm: deleteContact,
        });
      });

      expect(useUIStore.getState().confirmationModalOpen).toBe(true);

      // 2. User confirms
      await act(async () => {
        await useUIStore.getState().handleConfirm();
      });

      // 3. Modal should be closed, delete should have been called
      expect(deleteContact).toHaveBeenCalledTimes(1);
      expect(useUIStore.getState().confirmationModalOpen).toBe(false);
    });

    it('should handle contact creation from topbar workflow', () => {
      // 1. User clicks + button - show add modal
      act(() => {
        useUIStore.getState().setShowGlobalAddModal(true);
      });
      expect(useUIStore.getState().showGlobalAddModal).toBe(true);

      // 2. User submits form
      act(() => {
        useUIStore.getState().setSubmittingContact(true);
      });
      expect(useUIStore.getState().submittingContact).toBe(true);

      // 3. Submission completes - close modal
      act(() => {
        useUIStore.getState().setSubmittingContact(false);
        useUIStore.getState().setShowGlobalAddModal(false);
      });
      expect(useUIStore.getState().showGlobalAddModal).toBe(false);
      expect(useUIStore.getState().submittingContact).toBe(false);
    });

    it('should handle entity detail view with drawer and sidebars', () => {
      // 1. User clicks on entity - open drawer
      act(() => {
        useUIStore.getState().toggleDrawer('contact-789');
      });
      expect(useUIStore.getState().drawerOpen).toBe(true);

      // 2. User wants more details - open details sidebar
      act(() => {
        useUIStore.getState().setDetailsSidebarOpen(true);
      });
      expect(useUIStore.getState().detailsSidebarOpen).toBe(true);

      // 3. User wants AI assistance
      act(() => {
        useUIStore.getState().setAiAssistantOpen(true);
      });
      expect(useUIStore.getState().aiAssistantOpen).toBe(true);

      // 4. User resizes AI assistant
      act(() => {
        useUIStore.getState().setAiAssistantWidth(500);
      });
      expect(useUIStore.getState().aiAssistantWidth).toBe(500);

      // 5. User closes everything
      act(() => {
        useUIStore.getState().closeDrawer();
        useUIStore.getState().setDetailsSidebarOpen(false);
        useUIStore.getState().setAiAssistantOpen(false);
      });

      const state = useUIStore.getState();
      expect(state.drawerOpen).toBe(false);
      expect(state.detailsSidebarOpen).toBe(false);
      expect(state.aiAssistantOpen).toBe(false);
    });

    it('should handle global loading during data fetch', () => {
      // 1. Start loading
      act(() => {
        useUIStore.getState().setGlobalLoading(true, 'Fetching contacts...');
      });
      expect(useUIStore.getState().globalLoading).toBe(true);
      expect(useUIStore.getState().loadingMessage).toBe('Fetching contacts...');

      // 2. Update progress
      act(() => {
        useUIStore.getState().setGlobalLoading(true, 'Processing data...');
      });
      expect(useUIStore.getState().loadingMessage).toBe('Processing data...');

      // 3. Complete
      act(() => {
        useUIStore.getState().setGlobalLoading(false);
      });
      expect(useUIStore.getState().globalLoading).toBe(false);
      expect(useUIStore.getState().loadingMessage).toBeNull();
    });
  });

  // ===========================================================================
  // Edge Cases
  // ===========================================================================
  describe('Edge Cases', () => {
    it('should handle rapid toggle calls', () => {
      for (let i = 0; i < 10; i++) {
        act(() => {
          useUIStore.getState().toggleDetailsSidebar();
        });
      }

      // After even number of toggles, should be back to initial
      expect(useUIStore.getState().detailsSidebarOpen).toBe(false);
    });

    it('should handle opening confirmation while another is open', () => {
      const firstConfirm = vi.fn();
      const secondConfirm = vi.fn();

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'First',
          message: 'First message',
          onConfirm: firstConfirm,
        });
      });

      act(() => {
        useUIStore.getState().openConfirmation({
          title: 'Second',
          message: 'Second message',
          onConfirm: secondConfirm,
        });
      });

      // Second confirmation should replace first
      expect(useUIStore.getState().confirmationOptions?.title).toBe('Second');
    });

    it('should preserve AI assistant width when toggling', () => {
      act(() => {
        useUIStore.getState().setAiAssistantWidth(600);
      });

      act(() => {
        useUIStore.getState().toggleAiAssistant(); // open
      });

      act(() => {
        useUIStore.getState().toggleAiAssistant(); // close
      });

      // Width should be preserved
      expect(useUIStore.getState().aiAssistantWidth).toBe(600);
    });
  });

  // =========================================================================
  // Graph Mode Actions
  // =========================================================================

  describe('graph mode actions', () => {
    describe('setGraphViewMode', () => {
      it('sets viewMode to workRelationships', () => {
        act(() => {
          useUIStore.getState().setGraphViewMode('workRelationships');
        });
        expect(useUIStore.getState().graphMode.graphViewMode).toBe(
          'workRelationships'
        );
      });

      it('sets viewMode to tagLinked', () => {
        act(() => {
          useUIStore.getState().setGraphViewMode('tagLinked');
        });
        expect(useUIStore.getState().graphMode.graphViewMode).toBe('tagLinked');
      });

      it('defaults to workRelationships', () => {
        expect(useUIStore.getState().graphMode.graphViewMode).toBe(
          'workRelationships'
        );
      });
    });

    describe('setGraphDegrees', () => {
      it('sets degrees to 1', () => {
        act(() => {
          useUIStore.getState().setGraphDegrees(1);
        });
        expect(useUIStore.getState().graphMode.degrees).toBe(1);
      });

      it('sets degrees to 3', () => {
        act(() => {
          useUIStore.getState().setGraphDegrees(3);
        });
        expect(useUIStore.getState().graphMode.degrees).toBe(3);
      });

      it('defaults to 2', () => {
        expect(useUIStore.getState().graphMode.degrees).toBe(2);
      });
    });

    describe('setGraphStats', () => {
      it('updates graph stats', () => {
        const stats = {
          nodeCount: 42,
          edgeCount: 78,
          entityTypeCounts: { Contact: 25, Company: 12 },
          availableTags: [{ id: 't1', name: 'VIP' }],
        };

        act(() => {
          useUIStore.getState().setGraphStats(stats);
        });

        const { graphStats } = useUIStore.getState().graphMode;
        expect(graphStats.nodeCount).toBe(42);
        expect(graphStats.edgeCount).toBe(78);
        expect(graphStats.entityTypeCounts.Contact).toBe(25);
      });

      it('defaults to zero counts', () => {
        const { graphStats } = useUIStore.getState().graphMode;
        expect(graphStats.nodeCount).toBe(0);
        expect(graphStats.edgeCount).toBe(0);
      });
    });

    describe('openGraphSearch / closeGraphSearch', () => {
      it('opens the search overlay', () => {
        act(() => {
          useUIStore.getState().openGraphSearch();
        });
        expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(true);
      });

      it('closes the search overlay', () => {
        act(() => {
          useUIStore.getState().openGraphSearch();
        });
        act(() => {
          useUIStore.getState().closeGraphSearch();
        });
        expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(false);
      });
    });

    describe('openNodeDetail / closeNodeDetail', () => {
      it('opens node detail with selected node ID', () => {
        act(() => {
          useUIStore.getState().openNodeDetail('node-1');
        });
        const gm = useUIStore.getState().graphMode;
        expect(gm.nodeDetailOpen).toBe(true);
        expect(gm.selectedNodeId).toBe('node-1');
      });

      it('closes node detail and clears selected node', () => {
        act(() => {
          useUIStore.getState().openNodeDetail('node-1');
        });
        act(() => {
          useUIStore.getState().closeNodeDetail();
        });
        const gm = useUIStore.getState().graphMode;
        expect(gm.nodeDetailOpen).toBe(false);
        expect(gm.selectedNodeId).toBeNull();
      });
    });

    describe('setGraphCenterEntity', () => {
      it('sets center entity ID', () => {
        act(() => {
          useUIStore.getState().setGraphCenterEntity('entity-1');
        });
        expect(useUIStore.getState().graphMode.centerEntityId).toBe('entity-1');
      });

      it('clears center entity when set to null', () => {
        act(() => {
          useUIStore.getState().setGraphCenterEntity('entity-1');
        });
        act(() => {
          useUIStore.getState().setGraphCenterEntity(null);
        });
        expect(useUIStore.getState().graphMode.centerEntityId).toBeNull();
      });
    });

    describe('closeAllGraphOverlays', () => {
      it('closes all graph overlays at once', () => {
        act(() => {
          useUIStore.getState().openGraphSearch();
          useUIStore.getState().toggleGraphFilter();
          useUIStore.getState().openNodeDetail('node-1');
        });

        act(() => {
          useUIStore.getState().closeAllGraphOverlays();
        });

        const gm = useUIStore.getState().graphMode;
        expect(gm.searchOverlayOpen).toBe(false);
        expect(gm.filterPanelOpen).toBe(false);
        expect(gm.nodeDetailOpen).toBe(false);
      });
    });
  });

  // =========================================================================
  // Graph Mode Selectors
  // =========================================================================

  describe('graph mode selectors', () => {
    it('selectGraphMode returns graphMode state', () => {
      const state = useUIStore.getState();
      const graphMode = selectGraphMode(state);
      expect(graphMode).toBe(state.graphMode);
      expect(graphMode.degrees).toBe(2);
      expect(graphMode.graphViewMode).toBe('workRelationships');
    });

    it('selectViewMode returns view mode', () => {
      const state = useUIStore.getState();
      expect(selectViewMode(state)).toBe('classic');
    });
  });
});
