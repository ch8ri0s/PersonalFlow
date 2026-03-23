// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import { useConfirmationModal } from '../contexts/ConfirmationModalContext';

interface DeleteOptions {
  itemType?: string; // e.g., 'contact', 'company', 'reminder'
  itemName: string;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export const useDeleteConfirmation = () => {
  const { confirm } = useConfirmationModal();

  const confirmDelete = useCallback(
    (options: DeleteOptions) => {
      const itemType = options.itemType || 'item';
      const capitalizedType =
        itemType.charAt(0).toUpperCase() + itemType.slice(1);

      confirm({
        title: `Delete ${capitalizedType}`,
        message: `Are you sure you want to delete ${options.itemName}? This action cannot be undone.`,
        confirmText: 'Delete',
        cancelText: 'Cancel',
        variant: 'danger',
        onConfirm: options.onConfirm,
        onCancel: options.onCancel,
      });
    },
    [confirm]
  );

  return confirmDelete;
};
