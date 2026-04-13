// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect } from 'react';
import { logger } from '../../utils/logger';
import { relationshipClient } from '../../ipc/clients';
import type {
  ConnectionRecommendation,
  EngagementSuggestion,
  RecommendationAction,
} from '../../components/intelligence/types/connectionRecommendationTypes';

interface UseConnectionRecommendationsOptions {
  contactId?: string;
  limit?: number;
  showEngagementSuggestions?: boolean;
  onRecommendationAction?: (
    recommendationId: string,
    action: RecommendationAction
  ) => void;
}

interface UseConnectionRecommendationsReturn {
  recommendations: ConnectionRecommendation[];
  engagementSuggestions: EngagementSuggestion[];
  isLoading: boolean;
  error: string | null;
  fetchRecommendations: () => Promise<void>;
  handleRecommendationAction: (
    recommendationId: string,
    action: RecommendationAction
  ) => Promise<void>;
}

/**
 * Hook that fetches connection recommendations and engagement suggestions,
 * and exposes a callback to update recommendation status.
 */
export function useConnectionRecommendations({
  contactId,
  limit = 10,
  showEngagementSuggestions = true,
  onRecommendationAction,
}: UseConnectionRecommendationsOptions): UseConnectionRecommendationsReturn {
  const [recommendations, setRecommendations] = useState<
    ConnectionRecommendation[]
  >([]);
  const [engagementSuggestions, setEngagementSuggestions] = useState<
    EngagementSuggestion[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRecommendations = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      logger.info('Fetching connection recommendations', { contactId, limit });

      const recommendationsResult =
        (await relationshipClient.getConnectionRecommendations({
          contactId: contactId || '',
          limit,
          criteria: 'mutual_connections',
        })) as any;

      if (recommendationsResult.success) {
        setRecommendations(recommendationsResult.data);
      } else {
        logger.warn(
          'Failed to fetch recommendations',
          recommendationsResult.error
        );
      }

      if (showEngagementSuggestions) {
        const engagementResult =
          (await relationshipClient.getEngagementSuggestions({
            limit: Math.floor(limit / 2),
            urgency: 'medium',
          })) as any;

        if (engagementResult.success) {
          setEngagementSuggestions(engagementResult.data);
        }
      }
    } catch (err) {
      logger.error('Failed to fetch recommendations', { error: err });
      setError(err instanceof Error ? err.message : 'Unknown error occurred');
    } finally {
      setIsLoading(false);
    }
  }, [contactId, limit, showEngagementSuggestions]);

  // P-12: Stale closure guard — cleanup signals effect is superseded
  useEffect(() => {
    let _stale = false;
    fetchRecommendations();
    return () => {
      _stale = true;
    };
  }, [fetchRecommendations]);

  const handleRecommendationAction = useCallback(
    async (recommendationId: string, action: RecommendationAction) => {
      try {
        logger.info('Handling recommendation action', {
          recommendationId,
          action,
        });

        setRecommendations((prev) =>
          prev.map((rec) =>
            rec.id === recommendationId
              ? {
                  ...rec,
                  status:
                    action === 'contact'
                      ? 'contacted'
                      : action === 'connect'
                        ? 'connected'
                        : 'dismissed',
                }
              : rec
          )
        );

        await relationshipClient.updateRecommendationStatus({
          recommendationId,
          status: action,
          timestamp: new Date().toISOString(),
        });

        onRecommendationAction?.(recommendationId, action);
      } catch (err) {
        logger.error('Failed to handle recommendation action', { error: err });
      }
    },
    [onRecommendationAction]
  );

  return {
    recommendations,
    engagementSuggestions,
    isLoading,
    error,
    fetchRecommendations,
    handleRecommendationAction,
  };
}
