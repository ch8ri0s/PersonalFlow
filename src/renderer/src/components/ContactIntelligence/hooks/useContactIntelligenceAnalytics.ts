// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';
import type { UseContactIntelligenceAnalyticsReturn } from '../types/contactIntelligenceTypes';
import { logger } from '../../../utils/logger';

/**
 * Custom hook for Contact Intelligence analytics tracking
 * Provides standardized analytics event tracking for all CI features
 */
export const useContactIntelligenceAnalytics =
  (): UseContactIntelligenceAnalyticsReturn => {
    /**
     * Safe wrapper for analytics tracking
     */
    const safeTrack = useCallback(
      (eventName: string, properties: Record<string, any>) => {
        try {
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          window.kg?.invoke('analytics:track', {
            event: eventName,
            properties: {
              ...properties,
              component: 'contact_intelligence_panel',
              timestamp: new Date().toISOString(),
            },
          });
        } catch (error) {
          logger.warn('Analytics tracking failed:', { error });
        }
      },
      []
    );

    /**
     * Track contact enhancement events
     */
    const trackEnhancement = useCallback(
      (contactId: string, source: string, success: boolean, metadata?: any) => {
        const eventName = success
          ? 'contact_enhancement_success'
          : 'contact_enhancement_failure';

        safeTrack(eventName, {
          contact_id: contactId,
          enhancement_source: source,
          success,
          error_message: success ? undefined : metadata?.error,
          enhancement_data: success
            ? {
                has_linkedin: !!metadata?.linkedin,
                has_wikipedia: !!metadata?.wikipedia,
                confidence: metadata?.confidence,
                sources: metadata?.sources,
                processing_time_ms: metadata?.processingTime,
              }
            : undefined,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track duplicate detection events
     */
    const trackDuplicateDetection = useCallback(
      (action: string, contactId?: string, metadata?: any) => {
        const eventName = `duplicate_detection_${action}`;

        safeTrack(eventName, {
          action,
          contact_id: contactId,
          duplicates_found: metadata?.duplicatesFound,
          detection_time_ms: metadata?.detectionTime,
          confidence_threshold: metadata?.confidenceThreshold,
          merge_preview_shown: metadata?.mergePreviewShown,
          merge_confirmed: metadata?.mergeConfirmed,
          conflict_fields: metadata?.conflictFields,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track Gmail suggestion events
     */
    const trackGmailSuggestion = useCallback(
      (action: string, suggestionId?: string, metadata?: any) => {
        const eventName = `gmail_suggestion_${action}`;

        safeTrack(eventName, {
          action,
          suggestion_id: suggestionId,
          suggestion_email: metadata?.email,
          suggestion_name: metadata?.name,
          relevance_score: metadata?.relevanceScore,
          relationship_type: metadata?.relationshipType,
          frequency: metadata?.frequency,
          last_contact: metadata?.lastContact,
          source: metadata?.source, // 'gmail' or 'calendar'
          rejection_reason: metadata?.rejectionReason,
          added_to_blacklist: metadata?.addedToBlacklist,
          page: metadata?.page,
          total_suggestions: metadata?.totalSuggestions,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track modal events
     */
    const trackModalOpen = useCallback(
      (modalName: string, contactId?: string) => {
        safeTrack('contact_modal_opened', {
          modal_name: modalName,
          contact_id: contactId,
          timestamp: Date.now(),
        });
      },
      [safeTrack]
    );

    const trackModalClose = useCallback(
      (modalName: string, contactId?: string) => {
        safeTrack('contact_modal_closed', {
          modal_name: modalName,
          contact_id: contactId,
          timestamp: Date.now(),
        });
      },
      [safeTrack]
    );

    /**
     * Track panel interaction events
     */
    const trackPanelInteraction = useCallback(
      (interaction: string, metadata?: any) => {
        safeTrack('contact_intelligence_interaction', {
          interaction_type: interaction,
          selected_contact_id: metadata?.contactId,
          panel_visible: metadata?.panelVisible,
          feature_enabled: metadata?.featureEnabled,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track search and filter events
     */
    const trackSearch = useCallback(
      (
        searchType: string,
        query: string,
        resultsCount: number,
        metadata?: any
      ) => {
        safeTrack('contact_intelligence_search', {
          search_type: searchType,
          query_length: query?.length || 0,
          results_count: resultsCount,
          has_filters: !!metadata?.filters,
          filter_types: metadata?.filterTypes,
          search_time_ms: metadata?.searchTime,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track performance metrics
     */
    const trackPerformance = useCallback(
      (operation: string, duration: number, metadata?: any) => {
        safeTrack('contact_intelligence_performance', {
          operation,
          duration_ms: duration,
          success: metadata?.success !== false,
          error: metadata?.error,
          data_size: metadata?.dataSize,
          cache_hit: metadata?.cacheHit,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track feature usage and adoption
     */
    const trackFeatureUsage = useCallback(
      (feature: string, action: string, metadata?: any) => {
        safeTrack('contact_intelligence_feature_usage', {
          feature,
          action,
          user_type: metadata?.userType,
          feature_enabled: metadata?.featureEnabled,
          first_time_use: metadata?.firstTimeUse,
          session_duration: metadata?.sessionDuration,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track errors and exceptions
     */
    const trackError = useCallback(
      (errorType: string, error: Error | string, metadata?: any) => {
        const errorMessage = error instanceof Error ? error.message : error;
        const errorStack = error instanceof Error ? error.stack : undefined;

        safeTrack('contact_intelligence_error', {
          error_type: errorType,
          error_message: errorMessage,
          error_stack: errorStack,
          component: metadata?.component,
          action_attempted: metadata?.actionAttempted,
          user_context: metadata?.userContext,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track user satisfaction and feedback
     */
    const trackFeedback = useCallback(
      (feedbackType: string, rating?: number, metadata?: any) => {
        safeTrack('contact_intelligence_feedback', {
          feedback_type: feedbackType,
          rating,
          feedback_text: metadata?.feedbackText,
          feature: metadata?.feature,
          suggestion_id: metadata?.suggestionId,
          contact_id: metadata?.contactId,
          would_recommend: metadata?.wouldRecommend,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track data quality and confidence metrics
     */
    const trackDataQuality = useCallback(
      (dataType: string, quality: number, metadata?: any) => {
        safeTrack('contact_intelligence_data_quality', {
          data_type: dataType,
          quality_score: quality,
          confidence: metadata?.confidence,
          source_count: metadata?.sourceCount,
          verification_status: metadata?.verificationStatus,
          manual_corrections: metadata?.manualCorrections,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track A/B test events
     */
    const trackExperiment = useCallback(
      (
        experimentName: string,
        variant: string,
        action: string,
        metadata?: any
      ) => {
        safeTrack('contact_intelligence_experiment', {
          experiment_name: experimentName,
          variant,
          action,
          conversion: metadata?.conversion,
          value: metadata?.value,
          user_segment: metadata?.userSegment,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Track batch operations
     */
    const trackBatchOperation = useCallback(
      (operation: string, itemCount: number, metadata?: any) => {
        safeTrack('contact_intelligence_batch_operation', {
          operation,
          item_count: itemCount,
          success_count: metadata?.successCount,
          failure_count: metadata?.failureCount,
          processing_time_ms: metadata?.processingTime,
          batch_size: metadata?.batchSize,
          ...metadata,
        });
      },
      [safeTrack]
    );

    /**
     * Create a timing tracker for measuring operation duration
     */
    const createTimer = useCallback(
      (operation: string) => {
        const startTime = Date.now();

        return {
          end: (metadata?: any) => {
            const duration = Date.now() - startTime;
            trackPerformance(operation, duration, metadata);
            return duration;
          },
        };
      },
      [trackPerformance]
    );

    /**
     * Track session-level metrics
     */
    const trackSession = useCallback(
      (sessionType: string, metadata?: any) => {
        safeTrack('contact_intelligence_session', {
          session_type: sessionType,
          session_start: metadata?.sessionStart,
          session_end: metadata?.sessionEnd,
          session_duration: metadata?.sessionDuration,
          actions_performed: metadata?.actionsPerformed,
          contacts_viewed: metadata?.contactsViewed,
          enhancements_performed: metadata?.enhancementsPerformed,
          suggestions_reviewed: metadata?.suggestionsReviewed,
          ...metadata,
        });
      },
      [safeTrack]
    );

    return {
      trackEnhancement,
      trackDuplicateDetection,
      trackGmailSuggestion,
      trackModalOpen,
      trackModalClose,
      // Extended analytics methods
      trackPanelInteraction,
      trackSearch,
      trackPerformance,
      trackFeatureUsage,
      trackError,
      trackFeedback,
      trackDataQuality,
      trackExperiment,
      trackBatchOperation,
      createTimer,
      trackSession,
    };
  };
