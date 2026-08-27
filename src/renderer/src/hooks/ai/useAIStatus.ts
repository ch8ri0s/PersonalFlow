// SPDX-License-Identifier: EUPL-1.2
/**
 * useAIStatus Hook
 *
 * Provides access to AI provider status for the UI.
 * Shows which providers are available and what features are degraded.
 */

import { useState, useEffect, useCallback } from 'react';

import { intelligenceDirectClient } from '../../ipc/clients';

interface AIProviderDetails {
  name: string;
  available: boolean;
  active?: boolean;
  embeddingModel?: string;
  textModel?: string;
  chatModel?: string;
  embeddingDimensions?: number;
}

interface AIStatus {
  available: boolean;
  provider: string | null;
  degradedFeatures: string[];
  lastCheckedAt: string | null;
  providerDetails: Record<string, AIProviderDetails>;
  /** Per-capability serveability (additive, Story 51.2). */
  capabilities?: { chat: boolean; generate: boolean; embed: boolean };
}

interface UseAIStatusOptions {
  /** Polling interval in ms (default: 30000 = 30 seconds) */
  pollInterval?: number;
  /** Whether to auto-refresh status (default: true) */
  autoRefresh?: boolean;
}

interface UseAIStatusResult {
  /** Current AI status */
  status: AIStatus | null;
  /** Whether a specific feature is available */
  isFeatureAvailable: (feature: string) => boolean;
  /** Whether AI is generally available */
  isAvailable: boolean;
  /** Whether status is loading */
  isLoading: boolean;
  /** Error message if fetch failed */
  error: string | null;
  /** Manually refresh status */
  refresh: () => Promise<void>;
}

/**
 * Hook for monitoring AI provider status
 */
export function useAIStatus(
  options: UseAIStatusOptions = {}
): UseAIStatusResult {
  const { pollInterval = 30000, autoRefresh = true } = options;

  const [status, setStatus] = useState<AIStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const result = await intelligenceDirectClient.getAIStatus();
      if (result.success && result.data) {
        setStatus(result.data as AIStatus);
        setError(null);
      } else {
        setError(result.error || 'Failed to fetch AI status');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial fetch
  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Auto-refresh polling
  useEffect(() => {
    if (!autoRefresh || pollInterval <= 0) return;

    const intervalId = setInterval(fetchStatus, pollInterval);
    return () => clearInterval(intervalId);
  }, [autoRefresh, pollInterval, fetchStatus]);

  const isFeatureAvailable = useCallback(
    (feature: string): boolean => {
      if (!status) return false;
      return !status.degradedFeatures.includes(feature);
    },
    [status]
  );

  return {
    status,
    isFeatureAvailable,
    isAvailable: status?.available ?? false,
    isLoading,
    error,
    refresh: fetchStatus,
  };
}

/**
 * Feature names that depend on AI
 */
export const AI_DEPENDENT_FEATURES = {
  SEMANTIC_SEARCH: 'semantic-search',
  ENTITY_EXTRACTION: 'entity-extraction',
  DUPLICATE_DETECTION: 'duplicate-detection',
  EMBEDDING_GENERATION: 'embedding-generation',
} as const;
