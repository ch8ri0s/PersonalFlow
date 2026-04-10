// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { mergeDirectClient } from '../../ipc/clients';
import {
  extractErrorMessage,
  handleApiResponse,
  extractHistoryListData,
  extractRecentMergesData,
} from './utils';
import type { MergeHistory, GetHistoryParams } from './types';

export interface UseMergeHistoryReturn {
  mergeHistory: MergeHistory[];
  recentMerges: MergeHistory[];
  totalCount: number;
  hasMore: boolean;
  isLoading: boolean;
  error: string | null;
  getMergeHistory: (params?: GetHistoryParams) => Promise<void>;
  getRecentMerges: (limit?: number) => Promise<void>;
  clearError: () => void;
}

export const useMergeHistory = (): UseMergeHistoryReturn => {
  const [mergeHistory, setMergeHistory] = useState<MergeHistory[]>([]);
  const [recentMerges, setRecentMerges] = useState<MergeHistory[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getMergeHistory = useCallback(async (params?: GetHistoryParams) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await mergeDirectClient.getHistory({
        entityId: params?.entityId,
        limit: params?.limit ?? 50,
        offset: params?.offset ?? 0,
      });

      const { data, error: responseError } = handleApiResponse(
        response,
        'Failed to fetch merge history'
      );

      if (data) {
        const historyData = extractHistoryListData(data);
        setMergeHistory(historyData.history as MergeHistory[]);
        setTotalCount(historyData.totalCount);
        setHasMore(historyData.hasMore);
        logger.info('Fetched merge history:', {
          count: historyData.history.length,
          totalCount: historyData.totalCount,
          hasMore: historyData.hasMore,
        });
      } else {
        setError(responseError);
        logger.error('Failed to fetch merge history:', {
          error: responseError,
        });
      }
    } catch (err) {
      const errorMsg = extractErrorMessage(err);
      setError(errorMsg);
      logger.error('Error fetching merge history:', { error: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const getRecentMerges = useCallback(async (limit?: number) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await mergeDirectClient.getRecent(limit ?? 10);

      const { data, error: responseError } = handleApiResponse(
        response,
        'Failed to fetch recent merges'
      );

      if (data) {
        const recentData = extractRecentMergesData(data) as MergeHistory[];
        setRecentMerges(recentData);
        logger.info('Fetched recent merges:', { count: recentData.length });
      } else {
        setError(responseError);
        logger.error('Failed to fetch recent merges:', {
          error: responseError,
        });
      }
    } catch (err) {
      const errorMsg = extractErrorMessage(err);
      setError(errorMsg);
      logger.error('Error fetching recent merges:', { error: err });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    mergeHistory,
    recentMerges,
    totalCount,
    hasMore,
    isLoading,
    error,
    getMergeHistory,
    getRecentMerges,
    clearError,
  };
};
