// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import { useMergeUndo } from './useMergeUndo';
import { logger } from '../../utils/logger';

export interface UseMergeNotificationsReturn {
  showMergeSuccess: (params: MergeSuccessParams) => void;
  showMergeError: (error: string) => void;
  showUndoSuccess: () => void;
  showUndoError: (error: string) => void;
}

export interface MergeSuccessParams {
  mergeResult: {
    merge_history_id: string;
    deleted_entity_ids?: string[];
    deleted_entity_count?: number;
  };
  /** Called after a successful undo to navigate back (e.g., to duplicates list) */
  onUndoNavigate?: (restoredEntityId?: string) => void;
}

const UNDO_TOAST_DURATION = 30000; // 30 seconds to undo (AC #1)

export const useMergeNotifications = (): UseMergeNotificationsReturn => {
  const { t } = useTranslation();
  const toastApi = useToast();
  const { undoMerge } = useMergeUndo();

  const showUndoSuccess = useCallback(() => {
    toastApi.success(
      t('merge.undo.success', { defaultValue: 'Merge undone successfully' }),
      { duration: 3000 }
    );
    logger.info('Undo success notification shown');
  }, [t, toastApi]);

  const showUndoError = useCallback(
    (error: string) => {
      toastApi.error(
        `${t('merge.undo.error', { defaultValue: 'Failed to undo merge' })}: ${error}`,
        { duration: 5000 }
      );
      logger.error('Undo error notification shown', { error });
    },
    [t, toastApi]
  );

  const showMergeSuccess = useCallback(
    ({ mergeResult, onUndoNavigate }: MergeSuccessParams) => {
      const mergedCount =
        mergeResult.deleted_entity_count ||
        mergeResult.deleted_entity_ids?.length ||
        0;

      const message = t('merge.success.message', {
        count: mergedCount,
        defaultValue: `Successfully merged ${mergedCount} contact${mergedCount !== 1 ? 's' : ''}`,
      });

      toastApi.successWithUndo(
        message,
        async () => {
          logger.info('User clicked undo on merge notification', {
            mergeHistoryId: mergeResult.merge_history_id,
          });

          const undoResult = await undoMerge(mergeResult.merge_history_id);

          if (undoResult) {
            showUndoSuccess();
            const firstRestoredId = undoResult.restored_entities?.[0]?.id;
            onUndoNavigate?.(firstRestoredId);
          } else {
            showUndoError(
              t('merge.undo.error', { defaultValue: 'Failed to undo merge' })
            );
          }
        },
        {
          duration: UNDO_TOAST_DURATION,
          undoLabel: t('merge.success.undo', { defaultValue: 'Undo' }),
          description: t('merge.success.undoHint', {
            defaultValue: 'You can undo this merge within 30 seconds',
          }),
        }
      );

      logger.info('Merge success notification shown', {
        mergeHistoryId: mergeResult.merge_history_id,
        mergedCount,
      });
    },
    [t, toastApi, undoMerge, showUndoSuccess, showUndoError]
  );

  const showMergeError = useCallback(
    (error: string) => {
      toastApi.error(
        `${t('merge.error.message', { defaultValue: 'Merge failed' })}: ${error}`,
        { duration: 5000 }
      );
      logger.error('Merge error notification shown', { error });
    },
    [t, toastApi]
  );

  return {
    showMergeSuccess,
    showMergeError,
    showUndoSuccess,
    showUndoError,
  };
};
