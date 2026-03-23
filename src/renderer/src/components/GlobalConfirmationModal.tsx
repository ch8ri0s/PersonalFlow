// SPDX-License-Identifier: EUPL-1.2
/**
 * GlobalConfirmationModal - Renders confirmation modal using Zustand store
 *
 * This component should be rendered once at the app root level.
 * It reads state from uiStore and renders the ConfirmationModal component.
 */

import React from 'react';
import { useShallow } from 'zustand/shallow';
import { useUIStore, selectConfirmationModal } from '../stores';
import { ConfirmationModal } from '../ui';

export const GlobalConfirmationModal: React.FC = () => {
  const { isOpen, isLoading, options } = useUIStore(
    useShallow(selectConfirmationModal)
  );
  const closeConfirmation = useUIStore((state) => state.closeConfirmation);
  const handleConfirm = useUIStore((state) => state.handleConfirm);

  if (!options) {
    return null;
  }

  return (
    <ConfirmationModal
      isOpen={isOpen}
      onClose={closeConfirmation}
      onConfirm={handleConfirm}
      title={options.title}
      message={options.message}
      confirmText={options.confirmText}
      cancelText={options.cancelText}
      variant={options.variant}
      isLoading={isLoading}
    />
  );
};
