// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo } from 'react';
import { logger } from '../../../utils/logger';
import type {
  UseGmailSuggestionsReturn,
  GmailContactSuggestion,
  GmailSuggestionsState,
} from '../types/contactIntelligenceTypes';

/**
 * Custom hook for Gmail contact suggestions management
 * Handles loading, pagination, rejection, and blacklist functionality
 */
export const useGmailSuggestions = (): UseGmailSuggestionsReturn => {
  const [state, setState] = useState<GmailSuggestionsState>({
    suggestions: [],
    loading: false,
    error: null,
    pagination: {
      currentPage: 1,
      totalPages: 1,
      itemsPerPage: 10,
    },
    blacklist: new Set(),
  });

  /**
   * Track analytics events safely
   */
  const safeTrackEvent = useCallback((eventName: string, data: any) => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      window.kg?.invoke('analytics:track', {
        event: eventName,
        properties: data,
      });
    } catch (error) {
      logger.warn('Analytics tracking failed:', { error });
    }
  }, []);

  /**
   * Load Gmail contact suggestions with pagination
   */
  const loadSuggestions = useCallback(
    async (page: number = 1) => {
      setState((prev) => ({
        ...prev,
        loading: true,
        error: null,
      }));

      try {
        safeTrackEvent('gmail_suggestions_load_started', {
          page,
          items_per_page: state.pagination.itemsPerPage,
          source: 'contact_intelligence_panel',
        });

        // Convert page-based pagination to offset-based
        const limit = state.pagination.itemsPerPage;
        const offset = (page - 1) * limit;

        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const result = await window.kg.invoke('gmail:getContactSuggestions', {
          limit,
          offset,
        });

        if (result.success && result.data) {
          const suggestions = result.data;

          // Map suggestions to ensure they have all required fields
          const mappedSuggestions: GmailContactSuggestion[] = suggestions.map(
            (suggestion: any) => ({
              id: suggestion.id,
              name: suggestion.name,
              email: suggestion.email,
              frequency: suggestion.frequency || 0,
              lastContact: suggestion.lastContact
                ? new Date(suggestion.lastContact)
                : new Date(),
              source: suggestion.source || 'gmail',
              additionalData: suggestion.additionalData || {},
              relevanceScore: suggestion.relevanceScore,
              relationshipType: suggestion.relationshipType,
              suggestedAction: suggestion.suggestedAction,
              analysisMetadata: suggestion.analysisMetadata,
            })
          );

          // Simple pagination handling since the service doesn't return pagination metadata
          const totalSuggestions = mappedSuggestions.length;
          const totalPages = Math.ceil(totalSuggestions / limit) || 1;

          setState((prev) => ({
            ...prev,
            loading: false,
            suggestions: mappedSuggestions,
            pagination: {
              currentPage: page,
              totalPages: totalPages,
              itemsPerPage: limit,
            },
            blacklist: prev.blacklist, // Keep existing blacklist
            error: null,
          }));

          safeTrackEvent('gmail_suggestions_load_completed', {
            suggestions_count: mappedSuggestions.length,
            page,
            total_pages: totalPages,
            blacklist_size: 0, // Blacklist not implemented in service yet
            source: 'contact_intelligence_panel',
          });
        } else {
          const errorMessage =
            result.error || 'Failed to load Gmail suggestions';
          setState((prev) => ({
            ...prev,
            loading: false,
            error: errorMessage,
          }));

          safeTrackEvent('gmail_suggestions_load_failed', {
            error: errorMessage,
            page,
            source: 'contact_intelligence_panel',
          });
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error
            ? error.message
            : 'Unknown error loading suggestions';

        setState((prev) => ({
          ...prev,
          loading: false,
          error: errorMessage,
        }));

        safeTrackEvent('gmail_suggestions_load_error', {
          error: errorMessage,
          page,
          source: 'contact_intelligence_panel',
        });

        logger.error('Gmail suggestions loading error:', { error });
      }
    },
    [state.pagination.itemsPerPage, safeTrackEvent]
  );

  /**
   * Reject a suggestion with optional reason
   */
  const rejectSuggestion = useCallback(
    async (suggestionId: string, reason?: string) => {
      const suggestion = state.suggestions.find((s) => s.id === suggestionId);
      if (!suggestion) {
        throw new Error('Suggestion not found');
      }

      try {
        safeTrackEvent('gmail_suggestion_rejected', {
          suggestion_id: suggestionId,
          suggestion_name: suggestion.name,
          suggestion_email: suggestion.email,
          rejection_reason: reason,
          relevance_score: suggestion.relevanceScore,
          relationship_type: suggestion.relationshipType,
          source: 'contact_intelligence_panel',
        });

        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const result = await window.kg.invoke('gmail:rejectSuggestion', {
          suggestionId,
          reason,
        });

        if (result.success) {
          // Remove the rejected suggestion from the list
          setState((prev) => ({
            ...prev,
            suggestions: prev.suggestions.filter((s) => s.id !== suggestionId),
          }));

          safeTrackEvent('gmail_suggestion_rejection_completed', {
            suggestion_id: suggestionId,
            suggestion_name: suggestion.name,
            source: 'contact_intelligence_panel',
          });
        } else {
          const errorMessage = result.error || 'Failed to reject suggestion';
          setState((prev) => ({
            ...prev,
            error: errorMessage,
          }));

          safeTrackEvent('gmail_suggestion_rejection_failed', {
            suggestion_id: suggestionId,
            suggestion_name: suggestion.name,
            error: errorMessage,
            source: 'contact_intelligence_panel',
          });

          throw new Error(errorMessage);
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown rejection error';

        setState((prev) => ({
          ...prev,
          error: errorMessage,
        }));

        safeTrackEvent('gmail_suggestion_rejection_error', {
          suggestion_id: suggestionId,
          suggestion_name: suggestion.name,
          error: errorMessage,
          source: 'contact_intelligence_panel',
        });

        throw error;
      }
    },
    [state.suggestions, safeTrackEvent]
  );

  /**
   * Add suggestion to blacklist (permanent rejection)
   */
  const addToBlacklist = useCallback(
    (suggestionId: string) => {
      const suggestion = state.suggestions.find((s) => s.id === suggestionId);
      if (!suggestion) {
        logger.warn('Suggestion not found for blacklist:', { suggestionId });
        return;
      }

      setState((prev) => ({
        ...prev,
        blacklist: new Set([...prev.blacklist, suggestionId]),
        suggestions: prev.suggestions.filter((s) => s.id !== suggestionId),
      }));

      safeTrackEvent('gmail_suggestion_blacklisted', {
        suggestion_id: suggestionId,
        suggestion_name: suggestion.name,
        suggestion_email: suggestion.email,
        source: 'contact_intelligence_panel',
      });
    },
    [state.suggestions, safeTrackEvent]
  );

  /**
   * Change current page
   */
  const changePage = useCallback(
    (page: number) => {
      if (page < 1 || page > state.pagination.totalPages) {
        logger.warn('Invalid page number:', { page });
        return;
      }

      setState((prev) => ({
        ...prev,
        pagination: {
          ...prev.pagination,
          currentPage: page,
        },
      }));

      // Load suggestions for the new page
      loadSuggestions(page);
    },
    [state.pagination.totalPages, loadSuggestions]
  );

  /**
   * Reset suggestions state
   */
  const reset = useCallback(() => {
    setState({
      suggestions: [],
      loading: false,
      error: null,
      pagination: {
        currentPage: 1,
        totalPages: 1,
        itemsPerPage: 10,
      },
      blacklist: new Set(),
    });
  }, []);

  /**
   * Get suggestion by ID
   */
  const getSuggestionById = useCallback(
    (suggestionId: string) => {
      return state.suggestions.find((s) => s.id === suggestionId);
    },
    [state.suggestions]
  );

  /**
   * Check if suggestion is blacklisted
   */
  const isBlacklisted = useCallback(
    (suggestionId: string) => {
      return state.blacklist.has(suggestionId);
    },
    [state.blacklist]
  );

  /**
   * Filter suggestions by criteria
   */
  const filterSuggestions = useCallback(
    (criteria: {
      minRelevanceScore?: number;
      relationshipType?: string;
      source?: 'gmail' | 'calendar';
      minFrequency?: number;
    }) => {
      return state.suggestions.filter((suggestion) => {
        if (
          criteria.minRelevanceScore &&
          (suggestion.relevanceScore || 0) < criteria.minRelevanceScore
        ) {
          return false;
        }
        if (
          criteria.relationshipType &&
          suggestion.relationshipType !== criteria.relationshipType
        ) {
          return false;
        }
        if (criteria.source && suggestion.source !== criteria.source) {
          return false;
        }
        if (
          criteria.minFrequency &&
          suggestion.frequency < criteria.minFrequency
        ) {
          return false;
        }
        return true;
      });
    },
    [state.suggestions]
  );

  /**
   * Get suggestions statistics
   */
  const stats = useMemo(() => {
    const { suggestions } = state;

    if (suggestions.length === 0) {
      return {
        total: 0,
        averageRelevanceScore: 0,
        averageFrequency: 0,
        sourceBreakdown: { gmail: 0, calendar: 0 },
        relationshipTypes: {},
      };
    }

    const gmailCount = suggestions.filter((s) => s.source === 'gmail').length;
    const calendarCount = suggestions.filter(
      (s) => s.source === 'calendar'
    ).length;

    const relevanceScores = suggestions.map((s) => s.relevanceScore || 0);
    const averageRelevanceScore =
      relevanceScores.reduce((sum, score) => sum + score, 0) /
      relevanceScores.length;

    const frequencies = suggestions.map((s) => s.frequency);
    const averageFrequency =
      frequencies.reduce((sum, freq) => sum + freq, 0) / frequencies.length;

    const relationshipTypes = suggestions.reduce(
      (acc, s) => {
        if (s.relationshipType) {
          acc[s.relationshipType] = (acc[s.relationshipType] || 0) + 1;
        }
        return acc;
      },
      {} as Record<string, number>
    );

    return {
      total: suggestions.length,
      averageRelevanceScore: Math.round(averageRelevanceScore * 100) / 100,
      averageFrequency: Math.round(averageFrequency * 100) / 100,
      sourceBreakdown: { gmail: gmailCount, calendar: calendarCount },
      relationshipTypes,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.suggestions]);

  /**
   * Refresh current page
   */
  const refresh = useCallback(() => {
    loadSuggestions(state.pagination.currentPage);
  }, [loadSuggestions, state.pagination.currentPage]);

  return {
    suggestions: state.suggestions,
    loading: state.loading,
    error: state.error,
    pagination: state.pagination,
    blacklist: state.blacklist,
    loadSuggestions,
    rejectSuggestion,
    addToBlacklist,
    changePage,
    reset,
    // Additional utility methods
    getSuggestionById,
    isBlacklisted,
    filterSuggestions,
    stats,
    refresh,
  };
};
