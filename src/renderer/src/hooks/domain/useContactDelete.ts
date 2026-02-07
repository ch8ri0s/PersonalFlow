/**
 * useContactDelete Hook
 *
 * Handles contact deletion with cascade impact display and undo functionality.
 * Story 1.4: Delete Contact with Cascade
 */

import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast, rawToast } from '../app/useToast';
import { logger } from '../../utils/logger';
import { createElement } from 'react';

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

  // Fetch cascade impact when dialog opens
  const fetchCascadeImpact = useCallback(async () => {
    if (!contactId) return;

    setIsLoadingCascadeImpact(true);
    setCascadeImpact(null);

    try {
      const result = await window.kg.entity.getCascadeImpact({ id: contactId });
      if (result?.success && result.data) {
        setCascadeImpact(result.data);
      }
    } catch (err) {
      logger.error('Failed to fetch cascade impact:', { error: err });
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
      }
    },
    [contactId, fetchCascadeImpact]
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!contactId) return;

    setIsDeleting(true);

    try {
      const result = await window.kg.entity.delete({ id: contactId });

      if (result?.success && result.data) {
        const { deletedAt, cascadeCounts } = result.data;

        // Close dialog and navigate
        setDeleteDialogOpen(false);
        navigate('/contacts');

        // Track undo window start time
        const startTime = Date.now();

        // Create undo handler
        const handleUndo = async () => {
          // Check if still within undo window
          if (Date.now() - startTime > UNDO_WINDOW_MS) {
            toast.error(t('contacts.undoFailed'));
            return;
          }

          try {
            const restoreResult = await window.kg.entity.restore({
              id: contactId,
              deletedAt,
            });

            if (restoreResult?.success) {
              rawToast.dismiss();
              toast.success(t('contacts.contactRestored'));
              // Navigate back to the restored contact
              navigate(`/contacts/${contactId}`);
            } else {
              toast.error(t('contacts.undoFailed'));
            }
          } catch (undoErr) {
            logger.error('Failed to undo delete:', { error: undoErr });
            toast.error(t('contacts.undoFailed'));
          }
        };

        // Show custom toast with undo action button (10 second window)
        rawToast.custom(
          createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 16px',
                background: 'var(--toast-success-bg, #10b981)',
                color: 'white',
                borderRadius: '8px',
                fontSize: '14px',
                fontWeight: 500,
              },
            },
            createElement('span', null, t('contacts.contactDeleted')),
            createElement(
              'button',
              {
                onClick: handleUndo,
                style: {
                  marginLeft: 'auto',
                  padding: '4px 12px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  borderRadius: '4px',
                  color: 'white',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 500,
                },
              },
              t('common.undo')
            )
          ),
          { duration: UNDO_WINDOW_MS }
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
      }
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
  };
}
