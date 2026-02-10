import { useCallback } from 'react';
import { toast } from 'sonner';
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

  // Define helper functions first so they can be included in showMergeSuccess dependencies
  const showUndoSuccess = useCallback(() => {
    toast.success(t('merge.undo.success', { defaultValue: 'Merge undone successfully' }), {
      duration: 3000,
    });

    logger.info('Undo success notification shown');
  }, [t]);

  const showUndoError = useCallback(
    (error: string) => {
      toast.error(t('merge.undo.error', { defaultValue: 'Failed to undo merge' }), {
        description: error,
        duration: 5000,
      });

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

      toast.success(
        t('merge.success.message', {
          count: mergedCount,
          defaultValue: `Successfully merged ${mergedCount} contact${mergedCount !== 1 ? 's' : ''}`,
        }),
        {
          duration: UNDO_TOAST_DURATION,
          action: {
            label: t('merge.success.undo', { defaultValue: 'Undo' }),
            onClick: async () => {
              logger.info('User clicked undo on merge notification', {
                mergeHistoryId: mergeResult.merge_history_id,
              });

              const undoResult = await undoMerge(mergeResult.merge_history_id);

              if (undoResult) {
                showUndoSuccess();
                // Navigate to first restored entity if callback provided
                const firstRestoredId = undoResult.restored_entities?.[0]?.id;
                onUndoNavigate?.(firstRestoredId);
              } else {
                showUndoError(t('merge.undo.error', { defaultValue: 'Failed to undo merge' }));
              }
            },
          },
          description: t('merge.success.description', {
            defaultValue: 'You can undo this action within 30 seconds',
          }),
        }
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
      toast.error(t('merge.error.message', { defaultValue: 'Merge failed' }), {
        description: error,
        duration: 5000,
      });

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
