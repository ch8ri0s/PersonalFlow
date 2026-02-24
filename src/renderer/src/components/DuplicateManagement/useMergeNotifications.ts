// SPDX-License-Identifier: EUPL-1.2
/**
 * useMergeNotifications Hook
 *
 * Provides merge-specific toast notifications for the duplicate management UI.
 * Wraps the useToast hook with merge operation-specific messages.
 */

import { useCallback } from 'react';
import { useToast } from '../../hooks';
import {
  buildMergeSuccessMessage,
  buildMergeErrorMessage,
  buildUndoSuccessMessage,
  buildDismissSuccessMessage,
  buildDismissErrorMessage,
  MERGE_SUCCESS_CONFIG,
  UNDO_SUCCESS_CONFIG,
  MERGE_WARNING_CONFIG,
  MERGE_INFO_CONFIG,
  MERGE_LOADING_CONFIG,
  DISMISS_SUCCESS_CONFIG,
  DISMISS_ERROR_CONFIG,
  getMergeErrorConfig,
} from './helpers';

interface MergeSuccessParams {
  entityName?: string;
  mergedCount?: number;
  canUndo?: boolean;
  mergeHistoryId?: string;
}

interface MergeErrorParams {
  operation: 'merge' | 'undo' | 'validate' | 'preview';
  errorMessage?: string;
}

interface UndoSuccessParams {
  entityName?: string;
  restoredCount?: number;
}

export const useMergeNotifications = () => {
  const toast = useToast();

  /**
   * Show success notification after merge
   */
  const showMergeSuccess = useCallback(
    (params: MergeSuccessParams = {}) => {
      const { title, description } = buildMergeSuccessMessage(params);
      return toast.success(title, { description, ...MERGE_SUCCESS_CONFIG });
    },
    [toast]
  );

  /**
   * Show error notification for merge operations
   */
  const showMergeError = useCallback(
    (params: MergeErrorParams) => {
      const { title, description } = buildMergeErrorMessage(params);
      const config = getMergeErrorConfig(params.operation);
      return toast.error(title, { description, ...config });
    },
    [toast]
  );

  /**
   * Show success notification after undo
   */
  const showUndoSuccess = useCallback(
    (params: UndoSuccessParams = {}) => {
      const { title, description } = buildUndoSuccessMessage(params);
      return toast.success(title, { description, ...UNDO_SUCCESS_CONFIG });
    },
    [toast]
  );

  /**
   * Show warning notification
   */
  const showMergeWarning = useCallback(
    (message: string, description?: string) => {
      return toast.warning(message, { description, ...MERGE_WARNING_CONFIG });
    },
    [toast]
  );

  /**
   * Show info notification
   */
  const showMergeInfo = useCallback(
    (message: string, description?: string) => {
      return toast.info(message, { description, ...MERGE_INFO_CONFIG });
    },
    [toast]
  );

  /**
   * Show loading notification for merge operation
   */
  const showMergeLoading = useCallback(
    (message: string = 'Merging records...') => {
      return toast.loading(message, MERGE_LOADING_CONFIG);
    },
    [toast]
  );

  /**
   * Dismiss specific or all notifications
   */
  const dismissNotification = useCallback(
    (toastId?: string) => {
      toast.dismiss(toastId);
    },
    [toast]
  );

  /**
   * Show notification for dismissed duplicate group
   */
  const showDismissSuccess = useCallback(() => {
    const { title, description } = buildDismissSuccessMessage();
    return toast.success(title, { description, ...DISMISS_SUCCESS_CONFIG });
  }, [toast]);

  /**
   * Show error for dismiss operation
   */
  const showDismissError = useCallback(
    (errorMessage?: string) => {
      const { title, description } = buildDismissErrorMessage(errorMessage);
      return toast.error(title, { description, ...DISMISS_ERROR_CONFIG });
    },
    [toast]
  );

  return {
    showMergeSuccess,
    showMergeError,
    showUndoSuccess,
    showMergeWarning,
    showMergeInfo,
    showMergeLoading,
    showDismissSuccess,
    showDismissError,
    dismissNotification,
  };
};
