// SPDX-License-Identifier: EUPL-1.2
/**
 * Modal slice — the global add-contact modal, global add-company modal, the
 * shared confirmation dialog (including the async `handleConfirm` flow), the
 * command palette's open state, and the modal / layer presence counters fed by
 * `useModalPresence` and `useLayerPresence` (Story 86.2).
 */

import type { ModalSlice, UISliceCreator } from './types';

/** One step down, never below 0 — an over-release is a no-op. */
const releaseOne = (count: number): number => (count > 0 ? count - 1 : 0);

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

  // Command palette + presence counters
  commandPaletteOpen: false,
  modalCount: 0,
  layerCount: 0,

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

  setCommandPaletteOpen: (open) =>
    set({ commandPaletteOpen: open }, false, 'setCommandPaletteOpen'),

  toggleCommandPalette: () =>
    set(
      (state) => ({ commandPaletteOpen: !state.commandPaletteOpen }),
      false,
      'toggleCommandPalette'
    ),

  incrementModalCount: () =>
    set(
      (state) => ({ modalCount: state.modalCount + 1 }),
      false,
      'incrementModalCount'
    ),

  decrementModalCount: () =>
    set(
      (state) => ({ modalCount: releaseOne(state.modalCount) }),
      false,
      'decrementModalCount'
    ),

  incrementLayerCount: () =>
    set(
      (state) => ({ layerCount: state.layerCount + 1 }),
      false,
      'incrementLayerCount'
    ),

  decrementLayerCount: () =>
    set(
      (state) => ({ layerCount: releaseOne(state.layerCount) }),
      false,
      'decrementLayerCount'
    ),
});
