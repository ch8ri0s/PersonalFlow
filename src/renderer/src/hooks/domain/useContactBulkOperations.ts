// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactBulkOperations Hook
 *
 * Handles bulk operations on contacts: delete, update tags, export.
 * Story 1.13: Bulk Operations on Contacts
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { contactClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

export interface BulkOperationResult {
  total: number;
  successful: number;
  failed: number;
  results: Array<{ id: string; success: boolean; error?: string }>;
}

export interface BulkDeleteResult extends BulkOperationResult {
  /**
   * Undo snapshots — camelCase in the renderer; the IPC client transforms
   * `deletedAt` to the backend's `deleted_at` on the bulkRestore request.
   */
  snapshots?: Array<{ id: string; deletedAt: string }>;
}

export interface BulkExportResult {
  exportedCount: number;
  requestedCount: number;
  format: 'csv' | 'json' | 'vcard';
  // CSV format
  headers?: string[];
  rows?: string[][];
  // vCard format
  content?: string;
  // JSON format
  contacts?: unknown[];
}

export type TagOperation = 'add' | 'remove' | 'set';

/** Undo window duration in milliseconds (10 seconds as per AC) */
export const UNDO_WINDOW_MS = 10000;

export interface UseContactBulkOperationsReturn {
  /** Execute bulk delete */
  bulkDelete: (contactIds: string[]) => Promise<BulkDeleteResult | null>;
  /** Execute bulk tag update */
  bulkUpdateTags: (
    contactIds: string[],
    tags: string[],
    operation: TagOperation
  ) => Promise<BulkOperationResult | null>;
  /** Execute bulk export */
  bulkExport: (
    contactIds: string[],
    format?: 'csv' | 'json' | 'vcard'
  ) => Promise<BulkExportResult | null>;
  /** Undo the last bulk delete operation */
  undoBulkDelete: () => Promise<BulkOperationResult | null>;
  /** Whether any bulk operation is in progress */
  isLoading: boolean;
  /** Error from last operation */
  error: string | null;
  /** Clear error state */
  clearError: () => void;
  /** Whether undo is available (within time window and has delete state) */
  canUndo: boolean;
  /** Time remaining for undo in milliseconds */
  undoTimeRemaining: number;
}

export function useContactBulkOperations(): UseContactBulkOperationsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [undoTimeRemaining, setUndoTimeRemaining] = useState(0);

  // Store snapshots for undo functionality
  const deleteStateRef = useRef<{
    snapshots: Array<{ id: string; deletedAt: string }>;
    startTime: number;
  } | null>(null);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );

  // Clear undo state helper
  const clearUndoState = useCallback(() => {
    deleteStateRef.current = null;
    setCanUndo(false);
    setUndoTimeRemaining(0);
    if (undoTimeoutRef.current) {
      clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
      }
    };
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const bulkDelete = useCallback(
    async (contactIds: string[]): Promise<BulkDeleteResult | null> => {
      if (contactIds.length === 0) {
        setError('No contacts selected');
        return null;
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await contactClient.bulkDelete({ contactIds });

        if (!result?.success || !result.data) {
          const errorMessage = result?.error || 'Bulk delete failed';
          logger.error('Bulk delete failed:', { error: errorMessage });
          setError(errorMessage);
          return null;
        }

        // Store snapshots for undo
        if (result.data.snapshots && result.data.snapshots.length > 0) {
          deleteStateRef.current = {
            snapshots: result.data.snapshots,
            startTime: Date.now(),
          };
          setCanUndo(true);
          setUndoTimeRemaining(UNDO_WINDOW_MS);

          // Start countdown interval
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
          }
          countdownIntervalRef.current = setInterval(() => {
            const state = deleteStateRef.current;
            if (state) {
              const remaining = Math.max(
                0,
                UNDO_WINDOW_MS - (Date.now() - state.startTime)
              );
              setUndoTimeRemaining(remaining);
              if (remaining === 0) {
                clearUndoState();
              }
            }
          }, 100);

          // Clear undo state after window expires
          if (undoTimeoutRef.current) {
            clearTimeout(undoTimeoutRef.current);
          }
          undoTimeoutRef.current = setTimeout(() => {
            clearUndoState();
          }, UNDO_WINDOW_MS);
        }

        logger.info('Bulk delete completed', {
          total: result.data.total,
          successful: result.data.successful,
          failed: result.data.failed,
          hasUndoSnapshots: !!result.data.snapshots?.length,
        });

        return result.data;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        logger.error('Bulk delete error:', { error: err });
        setError(errorMessage);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [clearUndoState]
  );

  const undoBulkDelete =
    useCallback(async (): Promise<BulkOperationResult | null> => {
      const state = deleteStateRef.current;

      if (!state) {
        setError('No delete operation to undo');
        return null;
      }

      // Check if still within undo window
      if (Date.now() - state.startTime > UNDO_WINDOW_MS) {
        clearUndoState();
        setError('Undo window has expired');
        return null;
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await contactClient.bulkRestore({
          snapshots: state.snapshots,
        });

        if (!result?.success || !result.data) {
          const errorMessage = result?.error || 'Bulk restore failed';
          logger.error('Bulk restore failed:', { error: errorMessage });
          setError(errorMessage);
          return null;
        }

        // Clear undo state after successful restore
        clearUndoState();

        logger.info('Bulk restore completed', {
          total: result.data.total,
          successful: result.data.successful,
          failed: result.data.failed,
        });

        return result.data;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        logger.error('Bulk restore error:', { error: err });
        setError(errorMessage);
        return null;
      } finally {
        setIsLoading(false);
      }
    }, [clearUndoState]);

  const bulkUpdateTags = useCallback(
    async (
      contactIds: string[],
      tags: string[],
      operation: TagOperation
    ): Promise<BulkOperationResult | null> => {
      if (contactIds.length === 0) {
        setError('No contacts selected');
        return null;
      }

      if (tags.length === 0) {
        setError('No tags specified');
        return null;
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await contactClient.bulkUpdateTags({
          contactIds,
          tags,
          operation,
        });

        if (!result?.success || !result.data) {
          const errorMessage = result?.error || 'Bulk tag update failed';
          logger.error('Bulk tag update failed:', { error: errorMessage });
          setError(errorMessage);
          return null;
        }

        logger.info('Bulk tag update completed', {
          total: result.data.total,
          successful: result.data.successful,
          failed: result.data.failed,
          operation,
          tags,
        });

        return result.data;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        logger.error('Bulk tag update error:', { error: err });
        setError(errorMessage);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const bulkExport = useCallback(
    async (
      contactIds: string[],
      format: 'csv' | 'json' | 'vcard' = 'csv'
    ): Promise<BulkExportResult | null> => {
      if (contactIds.length === 0) {
        setError('No contacts selected');
        return null;
      }

      setIsLoading(true);
      setError(null);

      try {
        const result = await contactClient.bulkExport({
          contactIds,
          format,
        });

        if (!result?.success || !result.data) {
          const errorMessage = result?.error || 'Bulk export failed';
          logger.error('Bulk export failed:', { error: errorMessage });
          setError(errorMessage);
          return null;
        }

        logger.info('Bulk export completed', {
          exportedCount: result.data.exportedCount,
          requestedCount: result.data.requestedCount,
          format,
        });

        return result.data;
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        logger.error('Bulk export error:', { error: err });
        setError(errorMessage);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return {
    bulkDelete,
    bulkUpdateTags,
    bulkExport,
    undoBulkDelete,
    isLoading,
    error,
    clearError,
    canUndo,
    undoTimeRemaining,
  };
}
