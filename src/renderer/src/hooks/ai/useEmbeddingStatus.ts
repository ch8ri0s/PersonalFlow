// SPDX-License-Identifier: EUPL-1.2
/**
 * useEmbeddingStatus - Hook for embedding queue status
 *
 * Provides real-time status of the embedding queue including:
 * - Pending request count
 * - Processing status
 * - Estimated wait time
 * - Methods to enqueue and cancel embedding requests
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { intelligenceDirectClient } from '../../ipc/clients';

/**
 * Queue status from the embedding service
 */
export interface EmbeddingQueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  batchSize: number;
}

/**
 * Embedding result
 */
export interface EmbeddingResult {
  entityId: string;
  status: 'complete' | 'failed';
  errorMessage?: string;
}

/**
 * Hook return type
 */
export interface UseEmbeddingStatusReturn {
  /** Current queue status */
  status: EmbeddingQueueStatus | null;
  /** Whether status is loading */
  isLoading: boolean;
  /** Error message if any */
  error: string | null;
  /** Enqueue a new embedding request */
  enqueue: (entityId: string, priority?: number) => Promise<string>;
  /** Cancel an embedding request */
  cancel: (requestId: string) => Promise<boolean>;
  /** Get embedding result */
  getResult: (requestId: string) => Promise<EmbeddingResult>;
  /** Refresh queue status */
  refresh: () => Promise<void>;
}

/**
 * Polling interval for queue status updates
 */
const POLL_INTERVAL_MS = 2000;

/**
 * Hook for embedding queue status and operations
 */
export function useEmbeddingStatus(): UseEmbeddingStatusReturn {
  const [status, setStatus] = useState<EmbeddingQueueStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Fetch current queue status
   */
  const fetchStatus = useCallback(async () => {
    try {
      const result =
        (await intelligenceDirectClient.embeddingQueueStatus()) as any;

      if (result.success && result.data) {
        setStatus(result.data);
        setError(null);
      } else {
        setError(result.error || 'Failed to fetch embedding status');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Enqueue an embedding request
   */
  const enqueue = useCallback(
    async (entityId: string, priority = 0): Promise<string> => {
      const result = (await intelligenceDirectClient.embeddingEnqueue({
        entity_id: entityId,
        priority,
      })) as any;

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to enqueue embedding');
      }

      // Refresh status after enqueueing
      await fetchStatus();

      return result.data;
    },
    [fetchStatus]
  );

  /**
   * Cancel an embedding request
   */
  const cancel = useCallback(
    async (requestId: string): Promise<boolean> => {
      const result = (await intelligenceDirectClient.embeddingCancel({
        request_id: requestId,
      })) as any;

      if (!result.success || result.data === undefined) {
        throw new Error(result.error || 'Failed to cancel embedding');
      }

      // Refresh status after cancelling
      await fetchStatus();

      return result.data;
    },
    [fetchStatus]
  );

  /**
   * Get embedding result
   */
  const getResult = useCallback(
    async (requestId: string): Promise<EmbeddingResult> => {
      const result = (await intelligenceDirectClient.embeddingResult({
        request_id: requestId,
      })) as any;

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to get embedding result');
      }

      return result.data;
    },
    []
  );

  /**
   * Manual refresh
   */
  const refresh = useCallback(async () => {
    setIsLoading(true);
    await fetchStatus();
  }, [fetchStatus]);

  // Initial fetch
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Poll for status updates when there are pending items or processing
  useEffect(() => {
    const shouldPoll = status?.pending || status?.isProcessing;

    if (shouldPoll) {
      pollIntervalRef.current = setInterval(fetchStatus, POLL_INTERVAL_MS);
    }

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [status?.pending, status?.isProcessing, fetchStatus]);

  return {
    status,
    isLoading,
    error,
    enqueue,
    cancel,
    getResult,
    refresh,
  };
}

export default useEmbeddingStatus;
