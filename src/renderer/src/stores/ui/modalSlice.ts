// SPDX-License-Identifier: EUPL-1.2
/**
 * Modal slice — the global add-contact modal, global add-company modal, and the
 * shared confirmation dialog (including the async `handleConfirm` flow).
 */

import type { ModalSlice, UISliceCreator } from './types';

export const createModalSlice: UISliceCreator<ModalSlice> = (set, get) => ({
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

  setShowGlobalAddModal: (show, initialData = {}) =>
    set(
      { showGlobalAddModal: show, globalAddModalInitialData: initialData },
      false,
      'setShowGlobalAddModal'
    ),

  setSubmittingContact: (submitting) =>
    set({ submittingContact: submitting }, false, 'setSubmittingContact'),

  setShowGlobalAddCompanyModal: (show, initialData = {}) =>
    set(
      {
        showGlobalAddCompanyModal: show,
        globalAddCompanyModalInitialData: initialData,
      },
      false,
      'setShowGlobalAddCompanyModal'
    ),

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
});
