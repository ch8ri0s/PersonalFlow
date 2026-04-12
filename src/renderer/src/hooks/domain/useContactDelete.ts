// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactDelete Hook
 *
 * Handles contact deletion with cascade impact display and undo functionality.
 * Story 1.4: Delete Contact with Cascade
 *
 * Design: This hook returns status/result information and lets the component
 * decide UX actions (navigation, toasts) for better separation of concerns.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { entityDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

export interface CascadeImpact {
  relationCount: number;
  observationCount: number;
}

export interface CascadeCounts {
  relations: number;
  observations: number;
}

/** Result of a successful delete operation */
export interface DeleteResult {
  success: true;
  deletedAt: string;
  cascadeCounts: CascadeCounts;
}

/**
 * Error keys for localization.
 * Components should translate these keys using i18n.
 */
export const DELETE_ERROR_KEYS = {
  NO_CONTACT_ID: 'contacts.errors.noContactId',
  DELETE_FAILED: 'contacts.errors.deleteFailed',
  UNDO_EXPIRED: 'contacts.errors.undoExpired',
  RESTORE_FAILED: 'contacts.errors.restoreFailed',
  UNKNOWN: 'contacts.errors.unknown',
} as const;

export type DeleteErrorKey =
  (typeof DELETE_ERROR_KEYS)[keyof typeof DELETE_ERROR_KEYS];

/** Result of a failed delete operation */
export interface DeleteError {
  success: false;
  /** Error key for i18n translation (e.g., 'contacts.errors.noContactId') */
  errorKey: DeleteErrorKey;
  /** Raw error message for logging/debugging */
  errorMessage?: string;
}

/** Result of a successful restore operation */
export interface RestoreResult {
  success: true;
}

/** Result of a failed restore operation */
export interface RestoreError {
  success: false;
  /** Error key for i18n translation (e.g., 'contacts.errors.undoExpired') */
  errorKey: DeleteErrorKey;
  /** Raw error message for logging/debugging */
  errorMessage?: string;
}

export interface UseContactDeleteOptions {
  contactId: string | undefined;
  contactName: string;
  /**
   * Enable countdown updates for undoTimeRemaining.
   * When false (default), undoTimeRemaining is only set to UNDO_WINDOW_MS initially
   * and 0 when expired, avoiding unnecessary re-renders every 100ms.
   * Enable this only if your UI needs to display a live countdown.
   */
  enableCountdown?: boolean;
}

export interface UseContactDeleteReturn {
  /** Whether the delete dialog is open */
  deleteDialogOpen: boolean;
  /** Handle delete dialog open/close state change */
  handleDeleteDialogOpenChange: (open: boolean) => void;
  /** Confirm and execute the delete - returns result for component to handle UX */
  handleDeleteConfirm: () => Promise<DeleteResult | DeleteError>;
  /** Attempt to restore a deleted contact - returns result for component to handle UX */
  handleRestore: () => Promise<RestoreResult | RestoreError>;
  /** Whether the delete operation is in progress */
  isDeleting: boolean;
  /** Whether cascade impact is loading */
  isLoadingCascadeImpact: boolean;
  /** Cascade impact data (relations and observations to be deleted) */
  cascadeImpact: CascadeImpact | null;
  /** Whether cascade impact fetch failed */
  cascadeImpactError: boolean;
  /** Whether undo is available (within time window and has delete state) */
  canUndo: boolean;
  /** Time remaining for undo in milliseconds */
  undoTimeRemaining: number;
}

export const UNDO_WINDOW_MS = 10000;

export function useContactDelete({
  contactId,
  contactName,
  enableCountdown = false,
}: UseContactDeleteOptions): UseContactDeleteReturn {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [cascadeImpact, setCascadeImpact] = useState<CascadeImpact | null>(
    null
  );
  const [isLoadingCascadeImpact, setIsLoadingCascadeImpact] = useState(false);
  const [cascadeImpactError, setCascadeImpactError] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [undoTimeRemaining, setUndoTimeRemaining] = useState(0);

  // Track deletion state for undo functionality
  const deleteStateRef = useRef<{
    deletedAt: string;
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

  // Cleanup timeout and interval on unmount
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

  // Fetch cascade impact when dialog opens
  const fetchCascadeImpact = useCallback(async () => {
    if (!contactId) return;

    setIsLoadingCascadeImpact(true);
    setCascadeImpact(null);
    setCascadeImpactError(false);

    try {
      const result = await entityDirectClient.getCascadeImpact({
        id: contactId,
      });
      if (result?.success && result.data) {
        setCascadeImpact(result.data as CascadeImpact);
      } else {
        setCascadeImpactError(true);
      }
    } catch (err) {
      logger.error('Failed to fetch cascade impact:', { error: err });
      setCascadeImpactError(true);
    } finally {
      setIsLoadingCascadeImpact(false);
    }
  }, [contactId]);

  const handleDeleteDialogOpenChange = useCallback(
    async (open: boolean) => {
      setDeleteDialogOpen(open);

      if (open && contactId) {
        await fetchCascadeImpact();
      } else if (!open) {
        setCascadeImpact(null);
        setCascadeImpactError(false);
      }
    },
    [contactId, fetchCascadeImpact]
  );

  const handleDeleteConfirm = useCallback(async (): Promise<
    DeleteResult | DeleteError
  > => {
    if (!contactId) {
      return { success: false, errorKey: DELETE_ERROR_KEYS.NO_CONTACT_ID };
    }

    setIsDeleting(true);

    try {
      const result = await entityDirectClient.delete({ id: contactId });

      if (!result?.success || !result.data) {
        logger.error('Delete operation failed:', {
          error: result?.error,
          contactId,
        });
        setIsDeleting(false);
        return {
          success: false,
          errorKey: DELETE_ERROR_KEYS.DELETE_FAILED,
          errorMessage: result?.error,
        };
      }

      const { deletedAt, cascadeCounts } = result.data as {
        deletedAt: string;
        cascadeCounts: CascadeCounts;
      };

      // Store deletion state for undo
      deleteStateRef.current = { deletedAt, startTime: Date.now() };
      setCanUndo(true);
      setUndoTimeRemaining(UNDO_WINDOW_MS);

      // Start countdown interval for undoTimeRemaining (only if enabled)
      // This avoids unnecessary re-renders every 100ms when UI doesn't need live countdown
      if (enableCountdown) {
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
      }

      // Clear undo state after window expires
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
      }
      undoTimeoutRef.current = setTimeout(() => {
        clearUndoState();
      }, UNDO_WINDOW_MS);

      // Close dialog
      setDeleteDialogOpen(false);

      // Log the delete operation
      logger.info('Contact deleted with cascade', {
        metadata: {
          contactId,
          contactName,
          cascadeCounts,
          deletedAt,
        },
      });

      setIsDeleting(false);
      return { success: true, deletedAt, cascadeCounts };
    } catch (err) {
      logger.error('Failed to delete contact:', { error: err });
      setIsDeleting(false);
      return {
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNKNOWN,
        errorMessage: err instanceof Error ? err.message : undefined,
      };
    }
  }, [contactId, contactName, clearUndoState, enableCountdown]);

  const handleRestore = useCallback(async (): Promise<
    RestoreResult | RestoreError
  > => {
    if (!contactId) {
      return { success: false, errorKey: DELETE_ERROR_KEYS.NO_CONTACT_ID };
    }

    const state = deleteStateRef.current;

    // State is null if undo window expired or already restored
    if (!state) {
      return { success: false, errorKey: DELETE_ERROR_KEYS.UNDO_EXPIRED };
    }

    // Check if still within undo window (defensive check)
    if (Date.now() - state.startTime > UNDO_WINDOW_MS) {
      clearUndoState();
      return { success: false, errorKey: DELETE_ERROR_KEYS.UNDO_EXPIRED };
    }

    try {
      const restoreResult = await entityDirectClient.restore({
        id: contactId,
        deletedAt: state.deletedAt,
      });

      if (restoreResult?.success) {
        // Clear undo state after successful restore
        clearUndoState();
        logger.info('Contact restored successfully', { contactId });
        return { success: true };
      } else {
        return { success: false, errorKey: DELETE_ERROR_KEYS.RESTORE_FAILED };
      }
    } catch (err) {
      logger.error('Failed to undo delete:', { error: err });
      return {
        success: false,
        errorKey: DELETE_ERROR_KEYS.UNKNOWN,
        errorMessage: err instanceof Error ? err.message : undefined,
      };
    }
  }, [contactId, clearUndoState]);

  return {
    deleteDialogOpen,
    handleDeleteDialogOpenChange,
    handleDeleteConfirm,
    handleRestore,
    isDeleting,
    isLoadingCascadeImpact,
    cascadeImpact,
    cascadeImpactError,
    canUndo,
    undoTimeRemaining,
  };
}
