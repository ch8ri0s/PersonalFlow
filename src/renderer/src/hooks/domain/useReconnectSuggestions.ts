// SPDX-License-Identifier: EUPL-1.2
/**
 * useReconnectSuggestions (slice 1-reconnect-ui) — the renderer consumer of
 * `relationship:getEngagementSuggestions` (Story 55.2): contacts going cold,
 * stalest first. A failed call reports `error`; it never degrades to an empty
 * list, which the UI would read as "nobody to reconnect with".
 */
import { useEffect, useState } from 'react';
import { relationshipClient } from '../../ipc/clients';
import type { EngagementSuggestion } from '../../components/intelligence/types/connectionRecommendationTypes';

export interface UseReconnectSuggestionsResult {
  suggestions: EngagementSuggestion[];
  loading: boolean;
  error: string | null;
}

export function useReconnectSuggestions(
  limit: number
): UseReconnectSuggestionsResult {
  const [state, setState] = useState<UseReconnectSuggestionsResult>({
    suggestions: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      let next: UseReconnectSuggestionsResult;
      try {
        const result = await relationshipClient.getEngagementSuggestions({
          limit,
        });
        next =
          result.success && Array.isArray(result.data)
            ? { suggestions: result.data, loading: false, error: null }
            : {
                suggestions: [],
                loading: false,
                error: result.error ?? 'reconnect suggestions failed',
              };
      } catch (err) {
        next = {
          suggestions: [],
          loading: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
      if (active) setState(next);
    };
    void load();
    return () => {
      active = false;
    };
  }, [limit]);

  return state;
}
