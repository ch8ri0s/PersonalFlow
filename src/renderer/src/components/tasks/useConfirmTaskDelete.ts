// SPDX-License-Identifier: EUPL-1.2
/**
 * Deleting a task cannot be undone, so every task list asks first through
 * the shared confirmation dialog.
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useConfirmationModal } from '../../hooks/ui/useConfirmationModal';
import type { Task } from '../../ipc/operations/taskOperations';

export const useConfirmTaskDelete = (
  remove: (id: string) => Promise<unknown>
): ((task: Task) => void) => {
  const { t } = useTranslation();
  const { confirm } = useConfirmationModal();

  return useCallback(
    (task: Task) => {
      confirm({
        title: t('tasks.item.deleteConfirmTitle'),
        message: t('tasks.item.deleteConfirmMessage', {
          content: task.content,
        }),
        confirmText: t('common.delete'),
        cancelText: t('common.cancel'),
        variant: 'danger',
        onConfirm: async () => {
          await remove(task.id);
        },
      });
    },
    [confirm, remove, t]
  );
};
