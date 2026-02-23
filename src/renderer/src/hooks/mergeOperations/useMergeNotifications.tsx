// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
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
  const { undoMerge } = useMergeUndo();

  const showUndoSuccess = useCallback(() => {
    toast.success(t('merge.undo.success', { defaultValue: 'Merge undone successfully' }), {
      duration: 3000,
    });
    logger.info('Undo success notification shown');
  }, [t]);

  const showUndoError = useCallback(
    (error: string) => {
      toast.error(
        `${t('merge.undo.error', { defaultValue: 'Failed to undo merge' })}: ${error}`,
        { duration: 5000 }
      );
      logger.error('Undo error notification shown', { error });
    },
    [t]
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

      toast(
        (toastInstance) => {
          const handleUndo = async (): Promise<void> => {
            toast.dismiss(toastInstance.id);
            logger.info('User clicked undo on merge notification', {
              mergeHistoryId: mergeResult.merge_history_id,
            });

            const undoResult = await undoMerge(mergeResult.merge_history_id);

            if (undoResult) {
              showUndoSuccess();
              const firstRestoredId = undoResult.restored_entities?.[0]?.id;
              onUndoNavigate?.(firstRestoredId);
            } else {
              showUndoError(t('merge.undo.error', { defaultValue: 'Failed to undo merge' }));
            }
          };

          return (
            <span>
              {message}{' '}
              <button
                onClick={handleUndo}
                style={{
                  marginLeft: 8,
                  fontWeight: 600,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  background: 'none',
                  border: 'none',
                  color: 'inherit',
                  padding: 0,
                }}
              >
                {t('merge.success.undo', { defaultValue: 'Undo' })}
              </button>
            </span>
          );
        },
        { duration: UNDO_TOAST_DURATION }
      );

      logger.info('Merge success notification shown', {
        mergeHistoryId: mergeResult.merge_history_id,
        mergedCount,
      });
    },
    [t, undoMerge, showUndoSuccess, showUndoError]
  );

  const showMergeError = useCallback(
    (error: string) => {
      toast.error(
        `${t('merge.error.message', { defaultValue: 'Merge failed' })}: ${error}`,
        { duration: 5000 }
      );
      logger.error('Merge error notification shown', { error });
    },
    [t]
  );

  return {
    showMergeSuccess,
    showMergeError,
    showUndoSuccess,
    showUndoError,
  };
};
