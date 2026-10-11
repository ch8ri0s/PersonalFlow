// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useRef } from 'react';
import { logger } from '../../../utils/logger';
import {
  duplicateDirectClient,
  workflowContactClient,
  analyticsClient,
} from '../../../ipc/clients';
import type {
  UseDuplicateDetectionReturn,
  DuplicateDetectionState,
} from '../types/contactIntelligenceTypes';
import {
  mapDuplicateGroupsToContacts,
  averageDuplicateConfidence,
  computeDuplicateStats,
} from './useDuplicateDetection.helpers';

/**
 * Custom hook for duplicate contact detection and merging
 * Handles scanning, previewing, and merging duplicate contacts
 */
const initialState = (): DuplicateDetectionState => ({
  duplicates: [],
  loading: false,
  error: null,
  cancelled: false,
  mergeInProgress: new Set(),
});

export const useDuplicateDetection = (): UseDuplicateDetectionReturn => {
  const [state, setState] = useState<DuplicateDetectionState>(initialState);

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
   * Monotonic id of the latest scan. Starting a new find-all aborts the
   * previous one in the main process, so an older request can still resolve
   * (typically CANCELLED) after a newer one — its outcome must be dropped.
   */
  const latestScan = useRef(0);

  /**
   * Scan for duplicate contacts across the database
   */
  const scanForDuplicates = useCallback(async () => {
    const scanId = ++latestScan.current;
    const isCurrent = () => latestScan.current === scanId;

    setState((prev) => ({
      ...prev,
      loading: true,
      error: null,
      cancelled: false,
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

      if (!isCurrent()) return;

      if (result.success && result.data) {
        const duplicates = mapDuplicateGroupsToContacts(
          result.data.duplicate_groups
        );

        setState((prev) => ({
          ...prev,
          loading: false,
          duplicates,
          error: null,
          cancelled: false,
        }));

        safeTrackEvent('duplicate_detection_completed', {
          duplicates_found: duplicates.length,
          average_confidence: averageDuplicateConfidence(duplicates),
          source: 'contact_intelligence_panel',
        });
      } else if (result.code === 'CANCELLED') {
        // A stopped scan is an outcome of its own — the panel must not read
        // the cleared list as "no duplicates found".
        setState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          cancelled: true,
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
          cancelled: false,
        }));

        safeTrackEvent('duplicate_detection_failed', {
          error: errorMessage,
          source: 'contact_intelligence_panel',
        });
      }
    } catch (error) {
      if (!isCurrent()) return;
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Unknown error during duplicate scan';

      setState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage,
        cancelled: false,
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
    latestScan.current += 1;
    setState(initialState());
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
  const getStats = useCallback(
    () => computeDuplicateStats(state.duplicates),
    [state.duplicates]
  );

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
    cancelled: state.cancelled,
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
