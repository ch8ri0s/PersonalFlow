// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkApproveConfirmDialog Component
 *
 * Confirmation dialog for bulk approval/dismissal of AI suggestions.
 * Adds friction to bulk operations to enforce human-in-the-loop principle.
 *
 * @implements P0 fix for adversarial finding #6 - Bulk operations contradict human-in-the-loop
 */

import * as React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui/shadcn/alert-dialog';
import { cn } from '../../lib/utils';

export interface BulkApproveConfirmDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Callback when dialog open state changes */
  onOpenChange: (open: boolean) => void;
  /** Number of items being approved/dismissed */
  itemCount: number;
  /** The action being performed */
  action: 'approve' | 'dismiss';
  /** Callback when action is confirmed */
  onConfirm: () => void;
  /** Whether action is processing */
  isProcessing?: boolean;
}

const ActionIcon = ({ action }: { action: 'approve' | 'dismiss' }) =>
  action === 'approve' ? (
    <svg
      className="h-5 w-5 text-primary"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  ) : (
    <svg
      className="h-5 w-5 text-destructive"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );

const InfoIcon = ({ className }: { className?: string }) => (
  <svg
    className={cn('h-4 w-4 mt-0.5 flex-shrink-0', className)}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
    />
  </svg>
);

const LoadingSpinner = () => (
  <svg
    className="h-4 w-4 animate-spin mr-2"
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
    />
  </svg>
);

/**
 * Confirmation dialog for bulk AI suggestion operations
 *
 * This dialog adds necessary friction before bulk operations
 * to ensure users consciously choose to bypass individual review.
 */
export const BulkApproveConfirmDialog = ({
  open,
  onOpenChange,
  itemCount,
  action,
  onConfirm,
  isProcessing = false,
}: BulkApproveConfirmDialogProps) => {
  const actionVerb = action === 'approve' ? 'Approve' : 'Dismiss';
  const itemsText = itemCount === 1 ? '' : 's';
  const entityText = itemCount === 1 ? 'entity' : 'entities';

  const handleConfirm = React.useCallback(() => {
    onConfirm();
    onOpenChange(false);
  }, [onConfirm, onOpenChange]);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <ActionIcon action={action} />
            {actionVerb} {itemCount} Suggestion{itemsText}?
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-3">
            <p>
              You are about to <strong>{action}</strong> {itemCount} AI
              suggestion{itemsText} <strong>without individual review</strong>.
            </p>
            {action === 'approve' && (
              <div className="rounded-md bg-primary/10 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <InfoIcon className="text-primary" />
                  <div>
                    <p className="font-medium text-primary">
                      This will create {itemCount} new {entityText} in your
                      Knowledge Graph.
                    </p>
                    <p className="text-muted-foreground mt-1">
                      Consider reviewing suggestions individually, especially
                      those with low confidence scores.
                    </p>
                  </div>
                </div>
              </div>
            )}
            {action === 'dismiss' && (
              <div className="rounded-md bg-muted p-3 text-sm">
                <div className="flex items-start gap-2">
                  <InfoIcon className="text-muted-foreground" />
                  <div>
                    <p className="font-medium">
                      Dismissed suggestions are retained for audit purposes.
                    </p>
                    <p className="text-muted-foreground mt-1">
                      You can view them in the &quot;Dismissed&quot; filter
                      later.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isProcessing}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isProcessing}
            className={cn(
              action === 'dismiss' &&
                'bg-destructive text-destructive-foreground hover:bg-destructive/90'
            )}
          >
            {isProcessing ? (
              <>
                <LoadingSpinner />
                Processing...
              </>
            ) : (
              `Yes, ${action} all`
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default BulkApproveConfirmDialog;
