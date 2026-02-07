/**
 * useContactDelete Hook
 *
 * Handles contact deletion with cascade impact display and undo functionality.
 * Story 1.4: Delete Contact with Cascade
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import { logger } from '../../utils/logger';

export interface CascadeImpact {
  relationCount: number;
  observationCount: number;
}

export interface UseContactDeleteOptions {
  contactId: string | undefined;
  contactName: string;
}

export interface UseContactDeleteReturn {
  /** Whether the delete dialog is open */
  deleteDialogOpen: boolean;
  /** Handle delete dialog open/close state change */
  handleDeleteDialogOpenChange: (open: boolean) => void;
  /** Confirm and execute the delete */
  handleDeleteConfirm: () => Promise<void>;
  /** Whether the delete operation is in progress */
  isDeleting: boolean;
  /** Whether cascade impact is loading */
  isLoadingCascadeImpact: boolean;
  /** Cascade impact data (relations and observations to be deleted) */
  cascadeImpact: CascadeImpact | null;
  /** Whether cascade impact fetch failed */
  cascadeImpactError: boolean;
}

const UNDO_WINDOW_MS = 10000;

export function useContactDelete({
  contactId,
  contactName,
}: UseContactDeleteOptions): UseContactDeleteReturn {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [cascadeImpact, setCascadeImpact] = useState<CascadeImpact | null>(
    null
  );
  const [isLoadingCascadeImpact, setIsLoadingCascadeImpact] = useState(false);
  const [cascadeImpactError, setCascadeImpactError] = useState(false);

  // Fetch cascade impact when dialog opens
  const fetchCascadeImpact = useCallback(async () => {
    if (!contactId) return;

    setIsLoadingCascadeImpact(true);
    setCascadeImpact(null);
    setCascadeImpactError(false);

    try {
      const result = await window.kg.entity.getCascadeImpact({ id: contactId });
      if (result?.success && result.data) {
        setCascadeImpact(result.data);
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

  // Track deletion state for undo functionality
  const deleteStateRef = useRef<{
    deletedAt: string;
    startTime: number;
  } | null>(null);
  const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
      }
    };
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (!contactId) return;

    setIsDeleting(true);

    try {
      const result = await window.kg.entity.delete({ id: contactId });

      if (!result?.success || !result.data) {
        // Show error toast and keep dialog open for retry
        logger.error('Delete operation failed:', {
          error: result?.error,
          contactId,
        });
        toast.error(result?.error || t('contacts.deleteFailed'));
        return;
      }

      const { deletedAt, cascadeCounts } = result.data;

      // Store deletion state for undo
      deleteStateRef.current = { deletedAt, startTime: Date.now() };

      // Clear undo state after window expires
      if (undoTimeoutRef.current) {
        clearTimeout(undoTimeoutRef.current);
      }
      undoTimeoutRef.current = setTimeout(() => {
        deleteStateRef.current = null;
        undoTimeoutRef.current = null;
      }, UNDO_WINDOW_MS);

      // Close dialog and navigate
      setDeleteDialogOpen(false);
      navigate('/contacts');

      // Show success toast with undo action
      const undoToastId = toast.successWithUndo(
        t('contacts.contactDeleted'),
        async () => {
          const state = deleteStateRef.current;
          // State is null if undo window expired or already restored
          if (!state) {
            toast.error(t('contacts.undoFailed'));
            return;
          }

          // Check if still within undo window (defensive check)
          if (Date.now() - state.startTime > UNDO_WINDOW_MS) {
            toast.error(t('contacts.undoFailed'));
            return;
          }

          try {
            const restoreResult = await window.kg.entity.restore({
              id: contactId,
              deletedAt: state.deletedAt,
            });

            if (restoreResult?.success) {
              // Clear undo state after successful restore
              deleteStateRef.current = null;
              if (undoTimeoutRef.current) {
                clearTimeout(undoTimeoutRef.current);
                undoTimeoutRef.current = null;
              }
              toast.dismiss(undoToastId);
              toast.success(t('contacts.contactRestored'));
              navigate(`/contacts/${contactId}`);
            } else {
              toast.error(t('contacts.undoFailed'));
            }
          } catch (undoErr) {
            logger.error('Failed to undo delete:', { error: undoErr });
            toast.error(t('contacts.undoFailed'));
          }
        },
        { duration: UNDO_WINDOW_MS, undoLabel: t('common.undo') }
      );

      // Log the delete operation
      logger.info('Contact deleted with cascade', {
        metadata: {
          contactId,
          contactName,
          cascadeCounts,
          deletedAt,
        },
      });
    } catch (err) {
      logger.error('Failed to delete contact:', { error: err });
      toast.error(t('common.error'));
    } finally {
      setIsDeleting(false);
    }
  }, [contactId, contactName, navigate, t, toast]);

  return {
    deleteDialogOpen,
    handleDeleteDialogOpenChange,
    handleDeleteConfirm,
    isDeleting,
    isLoadingCascadeImpact,
    cascadeImpact,
    cascadeImpactError,
  };
}
