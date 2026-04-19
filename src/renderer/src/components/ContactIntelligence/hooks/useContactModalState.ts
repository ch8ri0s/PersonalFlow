// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import type {
  UseContactModalStateReturn,
  ContactModalStates,
} from '../types/contactIntelligenceTypes';

/**
 * Custom hook for managing contact modal states
 * Handles opening/closing of multiple modals with data passing
 */
export const useContactModalState = (): UseContactModalStateReturn => {
  const [modalStates, setModalStates] = useState<ContactModalStates>({
    standardContactModal: { isOpen: false, data: null },
    enhancementResultModal: { isOpen: false, data: null },
    gmailDetailModal: { isOpen: false, data: null },
    duplicatePreviewModal: { isOpen: false, data: null },
  });

  /**
   * Track analytics events safely
   */
  const safeTrackEvent = useCallback((eventName: string, data: any) => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      window.kg?.invoke('analytics:track', {
        event: eventName,
        properties: data,
      });
    } catch (error) {
      logger.warn('Analytics tracking failed:', { error });
    }
  }, []);

  /**
   * Open a specific modal with optional data
   */
  const openModal = useCallback(
    (modalName: keyof ContactModalStates, data?: any) => {
      setModalStates((prev) => ({
        ...prev,
        [modalName]: {
          isOpen: true,
          data: data || null,
        },
      }));

      // Track modal opening
      safeTrackEvent('contact_modal_opened', {
        modal_name: modalName,
        has_data: !!data,
        data_type: data ? typeof data : null,
        source: 'contact_intelligence_panel',
      });
    },
    [safeTrackEvent]
  );

  /**
   * Close a specific modal
   */
  const closeModal = useCallback(
    (modalName: keyof ContactModalStates) => {
      const currentModal = modalStates[modalName];

      setModalStates((prev) => ({
        ...prev,
        [modalName]: {
          isOpen: false,
          data: null,
        },
      }));

      // Track modal closing
      safeTrackEvent('contact_modal_closed', {
        modal_name: modalName,
        had_data: !!currentModal.data,
        source: 'contact_intelligence_panel',
      });
    },
    [modalStates, safeTrackEvent]
  );

  /**
   * Close all modals at once
   */
  const closeAllModals = useCallback(() => {
    const openModals = Object.entries(modalStates)
      .filter(([_, state]) => state.isOpen)
      .map(([name, _]) => name);

    setModalStates({
      standardContactModal: { isOpen: false, data: null },
      enhancementResultModal: { isOpen: false, data: null },
      gmailDetailModal: { isOpen: false, data: null },
      duplicatePreviewModal: { isOpen: false, data: null },
    });

    // Track bulk modal closing
    if (openModals.length > 0) {
      safeTrackEvent('contact_modals_closed_all', {
        closed_modals: openModals,
        count: openModals.length,
        source: 'contact_intelligence_panel',
      });
    }
  }, [modalStates, safeTrackEvent]);

  /**
   * Check if any modal is currently open
   */
  const isAnyModalOpen = useCallback(() => {
    return Object.values(modalStates).some((state) => state.isOpen);
  }, [modalStates]);

  /**
   * Check if a specific modal is open
   */
  const isModalOpen = useCallback(
    (modalName: keyof ContactModalStates) => {
      return modalStates[modalName].isOpen;
    },
    [modalStates]
  );

  /**
   * Get data for a specific modal
   */
  const getModalData = useCallback(
    (modalName: keyof ContactModalStates) => {
      return modalStates[modalName].data;
    },
    [modalStates]
  );

  /**
   * Open standard contact modal with contact data
   */
  const openStandardContactModal = useCallback(
    (contactData: any) => {
      openModal('standardContactModal', contactData);
    },
    [openModal]
  );

  /**
   * Open enhancement result modal with enhancement data
   */
  const openEnhancementResultModal = useCallback(
    (enhancementData: any) => {
      openModal('enhancementResultModal', enhancementData);
    },
    [openModal]
  );

  /**
   * Open Gmail detail modal with suggestion data
   */
  const openGmailDetailModal = useCallback(
    (suggestionData: any) => {
      openModal('gmailDetailModal', suggestionData);
    },
    [openModal]
  );

  /**
   * Open duplicate preview modal with duplicate data
   */
  const openDuplicatePreviewModal = useCallback(
    (duplicateData: any) => {
      openModal('duplicatePreviewModal', duplicateData);
    },
    [openModal]
  );

  /**
   * Close standard contact modal
   */
  const closeStandardContactModal = useCallback(() => {
    closeModal('standardContactModal');
  }, [closeModal]);

  /**
   * Close enhancement result modal
   */
  const closeEnhancementResultModal = useCallback(() => {
    closeModal('enhancementResultModal');
  }, [closeModal]);

  /**
   * Close Gmail detail modal
   */
  const closeGmailDetailModal = useCallback(() => {
    closeModal('gmailDetailModal');
  }, [closeModal]);

  /**
   * Close duplicate preview modal
   */
  const closeDuplicatePreviewModal = useCallback(() => {
    closeModal('duplicatePreviewModal');
  }, [closeModal]);

  /**
   * Update modal data without closing/reopening
   */
  const updateModalData = useCallback(
    (modalName: keyof ContactModalStates, newData: any) => {
      setModalStates((prev) => ({
        ...prev,
        [modalName]: {
          ...prev[modalName],
          data: newData,
        },
      }));

      // Track data update
      safeTrackEvent('contact_modal_data_updated', {
        modal_name: modalName,
        has_new_data: !!newData,
        source: 'contact_intelligence_panel',
      });
    },
    [safeTrackEvent]
  );

  /**
   * Get count of currently open modals
   */
  const getOpenModalCount = useCallback(() => {
    return Object.values(modalStates).filter((state) => state.isOpen).length;
  }, [modalStates]);

  /**
   * Get list of currently open modal names
   */
  const getOpenModalNames = useCallback(() => {
    return Object.entries(modalStates)
      .filter(([_, state]) => state.isOpen)
      .map(([name, _]) => name as keyof ContactModalStates);
  }, [modalStates]);

  /**
   * Toggle a modal (open if closed, close if open)
   */
  const toggleModal = useCallback(
    (modalName: keyof ContactModalStates, data?: any) => {
      if (modalStates[modalName].isOpen) {
        closeModal(modalName);
      } else {
        openModal(modalName, data);
      }
    },
    [modalStates, openModal, closeModal]
  );

  /**
   * Reset all modal states to closed
   */
  const resetAllModals = useCallback(() => {
    setModalStates({
      standardContactModal: { isOpen: false, data: null },
      enhancementResultModal: { isOpen: false, data: null },
      gmailDetailModal: { isOpen: false, data: null },
      duplicatePreviewModal: { isOpen: false, data: null },
    });

    safeTrackEvent('contact_modals_reset', {
      source: 'contact_intelligence_panel',
    });
  }, [safeTrackEvent]);

  return {
    modalStates,
    openModal,
    closeModal,
    closeAllModals,
    // Additional utility methods
    isAnyModalOpen,
    isModalOpen,
    getModalData,
    // Specific modal helpers
    openStandardContactModal,
    openEnhancementResultModal,
    openGmailDetailModal,
    openDuplicatePreviewModal,
    closeStandardContactModal,
    closeEnhancementResultModal,
    closeGmailDetailModal,
    closeDuplicatePreviewModal,
    // Advanced functionality
    updateModalData,
    getOpenModalCount,
    getOpenModalNames,
    toggleModal,
    resetAllModals,
  };
};
