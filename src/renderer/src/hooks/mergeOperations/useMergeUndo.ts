// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { mergeDirectClient } from '../../ipc/clients';
import { extractErrorMessage, handleApiResponse } from './utils';
import type { UndoResult, CanUndoResult } from './types';

export interface UseMergeUndoReturn {
  isLoading: boolean;
  error: string | null;
  undoMerge: (mergeId: string) => Promise<UndoResult | null>;
  canUndoMerge: (mergeId: string) => Promise<CanUndoResult | null>;
  clearError: () => void;
}

export const useMergeUndo = (): UseMergeUndoReturn => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const undoMerge = useCallback(
    async (mergeId: string): Promise<UndoResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await mergeDirectClient.undo(mergeId);

        const { data, error: responseError } = handleApiResponse<UndoResult>(
          response as any,
          'Failed to undo merge'
        );

        if (data) {
          logger.info('Merge undone successfully:', {
            mergeId,
            restoredEntities: data.restored_entities?.length || 0,
            relationshipsRestored: data.relationships_restored,
          });
          return data;
        }

        setError(responseError);
        logger.error('Failed to undo merge:', {
          error: responseError,
          mergeId,
        });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error undoing merge:', { error: err, mergeId });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const canUndoMerge = useCallback(
    async (mergeId: string): Promise<CanUndoResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await mergeDirectClient.canUndo(mergeId);

        const { data, error: responseError } = handleApiResponse<CanUndoResult>(
          response as any,
          'Failed to check undo status'
        );

        if (data) {
          logger.info('Can undo check complete:', {
            mergeId,
            canUndo: data.can_undo,
            reason: data.reason,
          });
          return data;
        }

        setError(responseError);
        logger.error('Failed to check undo status:', {
          error: responseError,
          mergeId,
        });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error checking undo status:', { error: err, mergeId });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isLoading,
    error,
    undoMerge,
    canUndoMerge,
    clearError,
  };
};
