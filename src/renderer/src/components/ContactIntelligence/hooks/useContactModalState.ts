// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo } from 'react';
import { logger } from '../../../utils/logger';
import type {
  UseContactModalStateReturn,
  ContactModalStates,
} from '../types/contactIntelligenceTypes';

const ANALYTICS_SOURCE = 'contact_intelligence_panel';

const INITIAL_MODAL_STATES: ContactModalStates = {
  standardContactModal: { isOpen: false, data: null },
  enhancementResultModal: { isOpen: false, data: null },
  gmailDetailModal: { isOpen: false, data: null },
  duplicatePreviewModal: { isOpen: false, data: null },
};

/**
 * Track analytics events safely. Module-level so it has no React deps.
 */
function safeTrackEvent(eventName: string, data: any): void {
  try {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    window.kg?.invoke('analytics:track', {
      event: eventName,
      properties: data,
    });
  } catch (error) {
    logger.warn('Analytics tracking failed:', { error });
  }
}

/**
 * Build the bound per-modal helper functions (openStandardContactModal,
 * closeGmailDetailModal, etc). Extracted so the main hook stays small.
 */
function buildSpecificModalHelpers(
  openModal: (name: keyof ContactModalStates, data?: any) => void,
  closeModal: (name: keyof ContactModalStates) => void
) {
  return {
    openStandardContactModal: (contactData: any) =>
      openModal('standardContactModal', contactData),
    openEnhancementResultModal: (enhancementData: any) =>
      openModal('enhancementResultModal', enhancementData),
    openGmailDetailModal: (suggestionData: any) =>
      openModal('gmailDetailModal', suggestionData),
    openDuplicatePreviewModal: (duplicateData: any) =>
      openModal('duplicatePreviewModal', duplicateData),
    closeStandardContactModal: () => closeModal('standardContactModal'),
    closeEnhancementResultModal: () => closeModal('enhancementResultModal'),
    closeGmailDetailModal: () => closeModal('gmailDetailModal'),
    closeDuplicatePreviewModal: () => closeModal('duplicatePreviewModal'),
  };
}

/**
 * Custom hook for managing contact modal states
 * Handles opening/closing of multiple modals with data passing
 */
export const useContactModalState = (): UseContactModalStateReturn => {
  const [modalStates, setModalStates] =
    useState<ContactModalStates>(INITIAL_MODAL_STATES);

  const openModal = useCallback(
    (modalName: keyof ContactModalStates, data?: any) => {
      setModalStates((prev) => ({
        ...prev,
        [modalName]: { isOpen: true, data: data || null },
      }));
      safeTrackEvent('contact_modal_opened', {
        modal_name: modalName,
        has_data: !!data,
        data_type: data ? typeof data : null,
        source: ANALYTICS_SOURCE,
      });
    },
    []
  );

  const closeModal = useCallback(
    (modalName: keyof ContactModalStates) => {
      const currentModal = modalStates[modalName];
      setModalStates((prev) => ({
        ...prev,
        [modalName]: { isOpen: false, data: null },
      }));
      safeTrackEvent('contact_modal_closed', {
        modal_name: modalName,
        had_data: !!currentModal.data,
        source: ANALYTICS_SOURCE,
      });
    },
    [modalStates]
  );

  const closeAllModals = useCallback(() => {
    const openModals = Object.entries(modalStates)
      .filter(([_, state]) => state.isOpen)
      .map(([name, _]) => name);
    setModalStates(INITIAL_MODAL_STATES);
    if (openModals.length > 0) {
      safeTrackEvent('contact_modals_closed_all', {
        closed_modals: openModals,
        count: openModals.length,
        source: ANALYTICS_SOURCE,
      });
    }
  }, [modalStates]);

  const isAnyModalOpen = useCallback(
    () => Object.values(modalStates).some((state) => state.isOpen),
    [modalStates]
  );

  const isModalOpen = useCallback(
    (modalName: keyof ContactModalStates) => modalStates[modalName].isOpen,
    [modalStates]
  );

  const getModalData = useCallback(
    (modalName: keyof ContactModalStates) => modalStates[modalName].data,
    [modalStates]
  );

  const updateModalData = useCallback(
    (modalName: keyof ContactModalStates, newData: any) => {
      setModalStates((prev) => ({
        ...prev,
        [modalName]: { ...prev[modalName], data: newData },
      }));
      safeTrackEvent('contact_modal_data_updated', {
        modal_name: modalName,
        has_new_data: !!newData,
        source: ANALYTICS_SOURCE,
      });
    },
    []
  );

  const getOpenModalCount = useCallback(
    () => Object.values(modalStates).filter((state) => state.isOpen).length,
    [modalStates]
  );

  const getOpenModalNames = useCallback(
    () =>
      Object.entries(modalStates)
        .filter(([_, state]) => state.isOpen)
        .map(([name, _]) => name as keyof ContactModalStates),
    [modalStates]
  );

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

  const resetAllModals = useCallback(() => {
    setModalStates(INITIAL_MODAL_STATES);
    safeTrackEvent('contact_modals_reset', { source: ANALYTICS_SOURCE });
  }, []);

  const specificHelpers = useMemo(
    () => buildSpecificModalHelpers(openModal, closeModal),
    [openModal, closeModal]
  );

  return {
    modalStates,
    openModal,
    closeModal,
    closeAllModals,
    isAnyModalOpen,
    isModalOpen,
    getModalData,
    ...specificHelpers,
    updateModalData,
    getOpenModalCount,
    getOpenModalNames,
    toggleModal,
    resetAllModals,
  };
};
