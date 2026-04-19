// SPDX-License-Identifier: EUPL-1.2
/**
 * useDataSourceSuggestions - Generic data source suggestions hook
 * Story 5.10 Task 3.4: Provides suggestion state for a specific data source.
 *
 * Uses existing generic `suggestion:*` IPC channels with sourceContext filtering.
 * Does NOT duplicate suggestion CRUD — reuses the existing generic handlers.
 */

import { useState, useCallback } from 'react';
import { suggestionClient } from '../../ipc/clients';

export interface UseDataSourceSuggestionsReturn {
  suggestions: any[];
  loading: boolean;
  error: string | null;
  totalCount: number;
  fetchSuggestions: (options?: {
    limit?: number;
    offset?: number;
  }) => Promise<void>;
}

export function useDataSourceSuggestions(
  sourceId: string
): UseDataSourceSuggestionsReturn {
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);

  const fetchSuggestions = useCallback(
    async (options?: { limit?: number; offset?: number }) => {
      setLoading(true);
      setError(null);
      try {
        const result = await suggestionClient.list({
          source_context: `${sourceId}_scan`,
          status: 'pending',
          limit: options?.limit ?? 50,
          offset: options?.offset ?? 0,
        });

        if (result?.success && result.data) {
          const data = Array.isArray(result.data)
            ? result.data
            : ((result.data as { suggestions?: unknown[] }).suggestions ?? []);
          setSuggestions(data as unknown[]);
          setTotalCount(
            (result.data as { total?: number }).total ??
              (Array.isArray(data) ? data.length : 0)
          );
        } else {
          setError(result?.error || 'Failed to fetch suggestions');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    },
    [sourceId]
  );

  return { suggestions, loading, error, totalCount, fetchSuggestions };
}
