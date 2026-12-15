// SPDX-License-Identifier: EUPL-1.2
/**
 * ManualMergeDialog
 *
 * Hosts the side-by-side merge review for two entities selected manually
 * in the contacts or companies table. Creates (or reuses) a 'manual'
 * duplicate group on the backend so the merge flows through the full
 * dedup pipeline: field selection, preview, merge history and undo.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui';
import { LoadingSpinner } from '../LoadingSpinner';
import { SideBySideComparisonView } from './SideBySideComparisonView';
import { useMergeNotifications } from './useMergeNotifications';
import { duplicateDirectClient } from '../../ipc/clients';
import { useMergeOperations, useTranslation } from '../../hooks';
import { logger } from '../../utils/logger';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';
import type {
  FieldSelections,
  RelationshipHandling,
} from '../../../../contracts/dedup/merge-operations.contract';

interface ManualMergeDialogProps {
  open: boolean;
  /** Exactly two entity ids selected in the table */
  entityIds: string[];
  entityType: 'Contact' | 'Company';
  onClose: () => void;
  /** Called after a successful merge (e.g. to clear table selection) */
  onMerged?: () => void;
  /** Called after the merge is undone from the success toast's Undo button */
  onUndone?: () => void;
}

export const ManualMergeDialog: React.FC<ManualMergeDialogProps> = ({
  open,
  entityIds,
  entityType,
  onClose,
  onMerged,
  onUndone,
}) => {
  const { tDuplicates } = useTranslation();
  const [group, setGroup] = useState<DuplicateGroup | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    executeMerge,
    validationResult,
    isLoading: isMerging,
  } = useMergeOperations();
  const notifications = useMergeNotifications();

  // Create (or reuse) the manual duplicate group when the dialog opens
  useEffect(() => {
    if (!open || entityIds.length < 2) {
      setGroup(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    duplicateDirectClient
      .createManualGroup({ entityIds, entityType })
      .then((response) => {
        if (cancelled) return;
        if (response.success && response.data) {
          setGroup(response.data);
        } else {
          setError(
            response.error || tDuplicates('manualMerge.errorCreatingGroup')
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : tDuplicates('manualMerge.errorCreatingGroup');
        setError(message);
        logger.error('Failed to create manual duplicate group:', {
          message,
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, entityIds, entityType, tDuplicates]);

  const handleMerge = useCallback(
    async (
      primaryEntityId: string,
      duplicateEntityIds: string[],
      fieldSelections: FieldSelections,
      relationshipHandling: RelationshipHandling
    ) => {
      if (!group) return;
      notifications.showMergeLoading(tDuplicates('actions.merging'));
      try {
        const result = await executeMerge({
          primaryEntityId,
          duplicateEntityIds,
          fieldSelections,
          relationshipHandling,
          createSnapshot: true,
        });
        notifications.dismissNotification('merge-loading');
        if (result) {
          // Tie the review decision to the manual group so it shows up
          // as merged in the duplicates workflow
          await duplicateDirectClient.markReviewed(group.id, 'merge');
          notifications.showMergeSuccess({
            mergedCount: duplicateEntityIds.length + 1,
            canUndo: true,
            mergeHistoryId: result.merge_history_id,
            onUndone,
          });
          onMerged?.();
          onClose();
        } else {
          notifications.showMergeError({
            operation: 'merge',
            errorMessage:
              validationResult?.errors?.[0] ||
              tDuplicates('manualMerge.errorMerging'),
          });
        }
      } catch (err) {
        notifications.dismissNotification('merge-loading');
        notifications.showMergeError({
          operation: 'merge',
          errorMessage:
            err instanceof Error
              ? err.message
              : tDuplicates('manualMerge.errorMerging'),
        });
      }
    },
    [
      group,
      executeMerge,
      notifications,
      validationResult,
      onMerged,
      onUndone,
      onClose,
      tDuplicates,
    ]
  );

  const handleDismiss = useCallback(async () => {
    if (!group) return;
    try {
      await duplicateDirectClient.dismiss(group.id);
      notifications.showDismissSuccess();
    } catch (err) {
      logger.error('Failed to dismiss manual duplicate group:', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      onClose();
    }
  }, [group, notifications, onClose]);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        className="max-w-5xl max-h-[85vh] overflow-y-auto"
        data-testid="manual-merge-dialog"
      >
        <DialogHeader>
          <DialogTitle>{tDuplicates('manualMerge.title')}</DialogTitle>
          <DialogDescription>
            {tDuplicates('manualMerge.description')}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div
            className="flex items-center justify-center py-12"
            data-testid="manual-merge-loading"
            role="status"
            aria-live="polite"
          >
            <LoadingSpinner size="md" centered={false} decorative />
          </div>
        )}

        {!isLoading && error && (
          <div
            className="rounded-lg border border-error-200 bg-error-50 dark:border-error-800 dark:bg-error-900/20 p-4"
            role="alert"
            data-testid="manual-merge-error"
          >
            <p className="text-sm text-error-800 dark:text-error-300">
              {error}
            </p>
          </div>
        )}

        {!isLoading && !error && group && (
          <SideBySideComparisonView
            group={group}
            onBack={onClose}
            onDismiss={handleDismiss}
            onMerge={handleMerge}
            isMerging={isMerging}
            validationErrors={validationResult?.errors}
            validationWarnings={validationResult?.warnings}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
