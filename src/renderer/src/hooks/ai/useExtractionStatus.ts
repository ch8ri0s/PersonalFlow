// SPDX-License-Identifier: EUPL-1.2
/**
 * useExtractionStatus - Hook for entity extraction queue status
 *
 * Provides real-time status of the extraction queue including:
 * - Pending request count
 * - Processing status
 * - Estimated wait time
 * - Methods to enqueue and cancel extraction requests
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { intelligenceDirectClient } from '../../ipc/clients';

/**
 * Queue status from the extraction service
 */
export interface ExtractionQueueStatus {
  pending: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  maxSize: number;
}

/**
 * Extraction request result
 */
export interface ExtractionResult {
  type: string;
  name: string;
  properties: Record<string, string | undefined>;
  confidence: number;
  sourceText: string;
}

/**
 * Hook return type
 */
export interface UseExtractionStatusReturn {
  /** Current queue status */
  status: ExtractionQueueStatus | null;
  /** Whether status is loading */
  isLoading: boolean;
  /** Error message if any */
  error: string | null;
  /** Enqueue a new extraction request */
  enqueue: (text: string, options?: EnqueueOptions) => Promise<string>;
  /** Cancel an extraction request */
  cancel: (requestId: string) => Promise<boolean>;
  /** Get extraction result */
  getResult: (requestId: string) => Promise<ExtractionResult[]>;
  /** Refresh queue status */
  refresh: () => Promise<void>;
}

interface EnqueueOptions {
  entityTypes?: string[];
  context?: string;
  priority?: number;
}

/**
 * Polling interval for queue status updates
 */
const POLL_INTERVAL_MS = 2000;

/**
 * Hook for entity extraction queue status and operations
 */
export function useExtractionStatus(): UseExtractionStatusReturn {
  const [status, setStatus] = useState<ExtractionQueueStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /**
   * Fetch current queue status
   */
  const fetchStatus = useCallback(async () => {
    try {
      const result =
        (await intelligenceDirectClient.extractionQueueStatus()) as any;

      if (result.success && result.data) {
        setStatus(result.data);
        setError(null);
      } else {
        setError(result.error || 'Failed to fetch extraction status');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Enqueue an extraction request
   */
  const enqueue = useCallback(
    async (text: string, options?: EnqueueOptions): Promise<string> => {
      const result = (await intelligenceDirectClient.extractionEnqueue({
        text,
        entity_types: options?.entityTypes,
        context: options?.context,
        priority: options?.priority ?? 0,
      })) as any;

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to enqueue extraction');
      }

      // Refresh status after enqueueing
      await fetchStatus();

      return result.data;
    },
    [fetchStatus]
  );

  /**
   * Cancel an extraction request
   */
  const cancel = useCallback(
    async (requestId: string): Promise<boolean> => {
      const result = (await intelligenceDirectClient.extractionCancel({
        request_id: requestId,
      })) as any;

      if (!result.success || result.data === undefined) {
        throw new Error(result.error || 'Failed to cancel extraction');
      }

      // Refresh status after cancelling
      await fetchStatus();

      return result.data;
    },
    [fetchStatus]
  );

  /**
   * Get extraction result
   */
  const getResult = useCallback(
    async (requestId: string): Promise<ExtractionResult[]> => {
      const result = (await intelligenceDirectClient.extractionResult({
        request_id: requestId,
      })) as any;

      if (!result.success) {
        throw new Error(result.error || 'Failed to get extraction result');
      }

      // Transform from snake_case to camelCase for frontend
      return (result.data || []).map(
        (entity: {
          type: string;
          name: string;
          properties: Record<string, string | undefined>;
          confidence: number;
          source_text: string;
        }) => ({
          type: entity.type,
          name: entity.name,
          properties: entity.properties,
          confidence: entity.confidence,
          sourceText: entity.source_text,
        })
      );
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

export default useExtractionStatus;
