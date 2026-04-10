// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { mergeDirectClient } from '../../ipc/clients';
import { extractErrorMessage, handleApiResponse } from './utils';
import type { MergeResult, ExecuteMergeParams } from './types';

export interface UseMergeExecutionReturn {
  isLoading: boolean;
  error: string | null;
  executeMerge: (params: ExecuteMergeParams) => Promise<MergeResult | null>;
  clearError: () => void;
}

export const useMergeExecution = (
  onSuccess?: () => void
): UseMergeExecutionReturn => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const executeMerge = useCallback(
    async (params: ExecuteMergeParams): Promise<MergeResult | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await mergeDirectClient.execute({
          primaryEntityId: params.primaryEntityId,
          duplicateEntityIds: params.duplicateEntityIds,
          fieldSelections: params.fieldSelections,
          createSnapshot: params.createSnapshot ?? true,
        });

        const { data, error: responseError } = handleApiResponse<MergeResult>(
          response as any,
          'Failed to execute merge'
        );

        if (data) {
          logger.info('Merge executed successfully:', {
            mergeHistoryId: data.merge_history_id,
            deletedEntities: data.deleted_entity_ids?.length || 0,
            relationshipsTransferred: data.relationships_transferred,
          });
          onSuccess?.();
          return data;
        }

        setError(responseError);
        logger.error('Failed to execute merge:', { error: responseError });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error executing merge:', { error: err });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [onSuccess]
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isLoading,
    error,
    executeMerge,
    clearError,
  };
};
