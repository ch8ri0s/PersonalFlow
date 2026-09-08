// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import {
  duplicateDirectClient,
  workflowContactClient,
  analyticsClient,
} from '../../../ipc/clients';
import type {
  UseDuplicateDetectionReturn,
  DuplicateContact,
  DuplicateDetectionState,
} from '../types/contactIntelligenceTypes';

/**
 * Custom hook for duplicate contact detection and merging
 * Handles scanning, previewing, and merging duplicate contacts
 */
export const useDuplicateDetection = (): UseDuplicateDetectionReturn => {
  const [state, setState] = useState<DuplicateDetectionState>({
    duplicates: [],
    loading: false,
    error: null,
    mergeInProgress: new Set(),
  });

  /**
   * Track analytics events safely
   */
  const safeTrackEvent = useCallback(
    (eventName: string, data?: Record<string, any>) => {
      try {
        analyticsClient.track({
          event: eventName,
          properties: data,
        });
      } catch (error) {
        logger.warn('Analytics tracking failed:', { error });
      }
    },
    []
  );

  /**
   * Scan for duplicate contacts across the database
   */
  const scanForDuplicates = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      loading: true,
      error: null,
      duplicates: [],
    }));

    try {
      safeTrackEvent('duplicate_detection_started', {
        source: 'contact_intelligence_panel',
      });

      // Use new duplicate detection endpoint
      const result = (await duplicateDirectClient.findAll({
        entityType: 'Contact',
        similarityThreshold: 0.6,
      })) as any;

      if (result.success && result.data) {
        // Transform duplicate groups to old format for compatibility.
        // duplicateDirectClient returns the wire payload verbatim, so keys
        // match the snake_case contract schema.
        const duplicates =
          result.data.duplicate_groups?.flatMap((group: any) => {
            if (!group.members || group.members.length < 2) return [];

            // Extract the representative and other members
            const representative = group.members.find(
              (m: any) => m.is_representative
            );
            const otherMembers = group.members.filter(
              (m: any) => !m.is_representative
            );

            // Create duplicate entries for each non-representative member
            return otherMembers.map((member: any) => ({
              id: member.entity_id,
              name:
                member.entity?.properties?.first_name &&
                member.entity?.properties?.last_name
                  ? `${member.entity.properties.first_name} ${member.entity.properties.last_name}`
                  : member.entity?.properties?.name || 'Unknown',
              email: member.entity?.properties?.email || '',
              company: member.entity?.properties?.company || '',
              confidence: group.confidence_score,
              conflictFields: Object.keys(member.field_scores || {}),
              mergePreview: {
                primaryContact: representative?.entity,
                duplicateContact: member.entity,
                suggestedMerge: representative?.entity,
              },
            }));
          }) || [];

        setState((prev) => ({
          ...prev,
          loading: false,
          duplicates,
          error: null,
        }));

        safeTrackEvent('duplicate_detection_completed', {
          duplicates_found: duplicates.length,
          average_confidence:
            duplicates.reduce(
              (sum: number, d: DuplicateContact) => sum + d.confidence,
              0
            ) / duplicates.length || 0,
          source: 'contact_intelligence_panel',
        });
      } else if (result.code === 'CANCELLED') {
        setState((prev) => ({
          ...prev,
          loading: false,
          error: null,
        }));
        safeTrackEvent('duplicate_detection_cancelled', {
          source: 'contact_intelligence_panel',
        });
      } else {
        const errorMessage = result.error || 'Failed to scan for duplicates';
        setState((prev) => ({
          ...prev,
          loading: false,
          error: errorMessage,
        }));

        safeTrackEvent('duplicate_detection_failed', {
          error: errorMessage,
          source: 'contact_intelligence_panel',
        });
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Unknown error during duplicate scan';

      setState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage,
      }));

      safeTrackEvent('duplicate_detection_error', {
        error: errorMessage,
        source: 'contact_intelligence_panel',
      });

      logger.error('Duplicate detection error:', error as Record<string, any>);
    }
  }, [safeTrackEvent]);

  /**
   * PERF-02 — abort an in-flight find-all via main-process AbortController
   */
  const cancelScan = useCallback(async () => {
    try {
      await duplicateDirectClient.cancelScan();
      safeTrackEvent('duplicate_detection_cancel_requested', {
        source: 'contact_intelligence_panel',
      });
    } catch (error) {
      logger.warn('Failed to cancel duplicate scan:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [safeTrackEvent]);

  /**
   * Merge a duplicate contact with its primary contact
   */
  const mergeDuplicate = useCallback(
    async (duplicateId: string) => {
      const duplicate = state.duplicates.find((d) => d.id === duplicateId);
      if (!duplicate) {
        throw new Error('Duplicate contact not found');
      }

      // Add to merge in progress
      setState((prev) => ({
        ...prev,
        mergeInProgress: new Set([...prev.mergeInProgress, duplicateId]),
      }));

      try {
        safeTrackEvent('duplicate_merge_started', {
          duplicate_id: duplicateId,
          duplicate_name: duplicate.name,
          duplicate_email: duplicate.email,
          confidence: duplicate.confidence,
          conflict_fields: duplicate.conflictFields,
          source: 'contact_intelligence_panel',
        });

        const result = await workflowContactClient.mergeEntities({
          primaryEntityId:
            duplicate.mergePreview?.primaryContact?.id || duplicateId,
          duplicateEntityIds: [duplicateId],
        });

        if (result.success) {
          // Remove the merged duplicate from the list
          setState((prev) => ({
            ...prev,
            duplicates: prev.duplicates.filter((d) => d.id !== duplicateId),
            mergeInProgress: new Set(
              [...prev.mergeInProgress].filter((id) => id !== duplicateId)
            ),
          }));

          safeTrackEvent('duplicate_merge_completed', {
            duplicate_id: duplicateId,
            duplicate_name: duplicate.name,
            merge_result: result.data,
            source: 'contact_intelligence_panel',
          });
        } else {
          const errorMessage =
            result.error || 'Failed to merge duplicate contact';

          setState((prev) => ({
            ...prev,
            mergeInProgress: new Set(
              [...prev.mergeInProgress].filter((id) => id !== duplicateId)
            ),
            error: errorMessage,
          }));

          safeTrackEvent('duplicate_merge_failed', {
            duplicate_id: duplicateId,
            duplicate_name: duplicate.name,
            error: errorMessage,
            source: 'contact_intelligence_panel',
          });

          throw new Error(errorMessage);
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown merge error';

        setState((prev) => ({
          ...prev,
          mergeInProgress: new Set(
            [...prev.mergeInProgress].filter((id) => id !== duplicateId)
          ),
          error: errorMessage,
        }));

        safeTrackEvent('duplicate_merge_error', {
          duplicate_id: duplicateId,
          duplicate_name: duplicate.name,
          error: errorMessage,
          source: 'contact_intelligence_panel',
        });

        throw error;
      }
    },
    [state.duplicates, safeTrackEvent]
  );

  /**
   * Preview what a merge would look like
   */
  const previewMerge = useCallback(
    (duplicateId: string) => {
      const duplicate = state.duplicates.find((d) => d.id === duplicateId);
      if (!duplicate) {
        logger.warn('Duplicate contact not found for preview:', {
          duplicateId,
        });
        return;
      }

      safeTrackEvent('duplicate_merge_preview', {
        duplicate_id: duplicateId,
        duplicate_name: duplicate.name,
        duplicate_email: duplicate.email,
        confidence: duplicate.confidence,
        source: 'contact_intelligence_panel',
      });

      // This would typically open a modal or show preview UI
      // The actual preview logic would be handled by the parent component
      logger.info('Preview merge for duplicate:', duplicate);
    },
    [state.duplicates, safeTrackEvent]
  );

  /**
   * Reset duplicate detection state
   */
  const reset = useCallback(() => {
    setState({
      duplicates: [],
      loading: false,
      error: null,
      mergeInProgress: new Set(),
    });
  }, []);

  /**
   * Get duplicate by ID
   */
  const getDuplicateById = useCallback(
    (duplicateId: string) => {
      return state.duplicates.find((d) => d.id === duplicateId);
    },
    [state.duplicates]
  );

  /**
   * Check if a duplicate is currently being merged
   */
  const isMergeInProgress = useCallback(
    (duplicateId: string) => {
      return state.mergeInProgress.has(duplicateId);
    },
    [state.mergeInProgress]
  );

  /**
   * Get duplicate detection statistics
   */
  const getStats = useCallback(() => {
    const { duplicates } = state;

    if (duplicates.length === 0) {
      return {
        total: 0,
        averageConfidence: 0,
        highConfidence: 0,
        mediumConfidence: 0,
        lowConfidence: 0,
      };
    }

    const highConfidence = duplicates.filter((d) => d.confidence >= 0.8).length;
    const mediumConfidence = duplicates.filter(
      (d) => d.confidence >= 0.6 && d.confidence < 0.8
    ).length;
    const lowConfidence = duplicates.filter((d) => d.confidence < 0.6).length;
    const averageConfidence =
      duplicates.reduce((sum, d) => sum + d.confidence, 0) / duplicates.length;

    return {
      total: duplicates.length,
      averageConfidence: Math.round(averageConfidence * 100) / 100,
      highConfidence,
      mediumConfidence,
      lowConfidence,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.duplicates]);

  /**
   * Filter duplicates by confidence threshold
   */
  const filterByConfidence = useCallback(
    (minConfidence: number = 0.6) => {
      return state.duplicates.filter((d) => d.confidence >= minConfidence);
    },
    [state.duplicates]
  );

  return {
    duplicates: state.duplicates,
    loading: state.loading,
    error: state.error,
    mergeInProgress: state.mergeInProgress,
    scanForDuplicates,
    cancelScan,
    mergeDuplicate,
    previewMerge,
    reset,
    // Additional utility methods
    getDuplicateById,
    isMergeInProgress,
    getStats,
    filterByConfidence,
  };
};
