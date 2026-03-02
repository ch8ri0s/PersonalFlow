// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkDeleteDialog Component
 * Story 1.13: Bulk Operations on Contacts
 *
 * Confirmation dialog for bulk delete operation with contact list preview.
 */

import React from 'react';
import { AlertTriangle, Loader2, User } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  ScrollArea,
} from '../../ui';
import { useTranslation } from '../../hooks';

/** Maximum contacts to show in the preview list */
const MAX_PREVIEW_CONTACTS = 5;

export interface ContactPreview {
  id: string;
  name: string;
}

export interface BulkDeleteDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Number of contacts to delete */
  count: number;
  /** Callback when delete is confirmed */
  onConfirm: () => void;
  /** Whether the delete operation is in progress */
  isDeleting?: boolean;
  /** Optional list of contacts for preview (shows first N contacts) */
  contacts?: ContactPreview[];
}

export const BulkDeleteDialog: React.FC<BulkDeleteDialogProps> = ({
  open,
  onOpenChange,
  count,
  onConfirm,
  isDeleting = false,
  contacts = [],
}) => {
  const { tContacts, tCommon } = useTranslation();

  const handleConfirm = (e: React.MouseEvent) => {
    e.preventDefault();
    onConfirm();
  };

  // Show preview of contacts to be deleted
  const previewContacts = contacts.slice(0, MAX_PREVIEW_CONTACTS);
  const remainingCount = count - previewContacts.length;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="bulk-delete-dialog">
        <AlertDialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="h-5 w-5 text-destructive" />
            </div>
            <AlertDialogTitle data-testid="bulk-delete-title">
              {tContacts('bulkActions.deleteConfirmTitle', { count }) ||
                `Delete ${count} contacts?`}
            </AlertDialogTitle>
          </div>
          <AlertDialogDescription
            className="pt-2"
            data-testid="bulk-delete-description"
          >
            {tContacts('bulkActions.deleteConfirmDescription', { count }) ||
              `This will permanently delete ${count} contacts and all their associated data including emails, phones, notes, and relationships. This action cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Contact Preview List */}
        {previewContacts.length > 0 && (
          <div className="my-2" data-testid="bulk-delete-preview">
            <ScrollArea className="max-h-[150px] rounded-md border bg-muted/30 p-2">
              <ul className="space-y-1">
                {previewContacts.map((contact) => (
                  <li
                    key={contact.id}
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                    data-testid={`bulk-delete-preview-${contact.id}`}
                  >
                    <User className="h-3 w-3 flex-shrink-0" />
                    <span className="truncate">{contact.name}</span>
                  </li>
                ))}
                {remainingCount > 0 && (
                  <li
                    className="text-sm text-muted-foreground italic"
                    data-testid="bulk-delete-preview-more"
                  >
                    {tContacts('bulkActions.andMoreContacts', {
                      count: remainingCount,
                    }) || `...and ${remainingCount} more`}
                  </li>
                )}
              </ul>
            </ScrollArea>
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={isDeleting}
            data-testid="bulk-delete-cancel"
          >
            {tCommon('cancel') || 'Cancel'}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="bulk-delete-confirm"
          >
            {isDeleting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tContacts('bulkActions.deleting') || 'Deleting...'}
              </>
            ) : (
              tContacts('bulkActions.deleteConfirm', { count }) ||
              `Delete ${count} contacts`
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default BulkDeleteDialog;
