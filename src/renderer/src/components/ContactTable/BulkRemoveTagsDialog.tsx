// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkRemoveTagsDialog Component
 * Story 1.13: Bulk Operations on Contacts (AC #2 - Separate Remove Tag action)
 *
 * Dedicated dialog for removing tags from multiple contacts.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { Minus, X, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Badge,
  Label,
} from '../../ui';
import { useTranslation } from '../../hooks';

export interface BulkRemoveTagsDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Number of contacts being updated */
  count: number;
  /** Callback when tags are confirmed for removal */
  onConfirm: (tags: string[]) => void;
  /** Whether the operation is in progress */
  isUpdating?: boolean;
  /** Available tags for selection (tags that exist on contacts) */
  availableTags?: string[];
}

export const BulkRemoveTagsDialog: React.FC<BulkRemoveTagsDialogProps> = ({
  open,
  onOpenChange,
  count,
  onConfirm,
  isUpdating = false,
  availableTags = [],
}) => {
  const { tContacts, tCommon } = useTranslation();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      setSelectedTags([]);
    }
  }, [open]);

  const handleTagClick = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  const handleConfirm = useCallback(() => {
    if (selectedTags.length > 0) {
      onConfirm(selectedTags);
    }
  }, [selectedTags, onConfirm]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="bulk-remove-tags-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Minus className="h-5 w-5" />
            {tContacts('bulkActions.removeTagsTitle') || 'Remove Tags'}
          </DialogTitle>
          <DialogDescription>
            {tContacts('bulkActions.removeTagsDescription', { count }) ||
              `Select tags to remove from ${count} contacts.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Selected tags to remove */}
          {selectedTags.length > 0 && (
            <div className="space-y-2">
              <Label>
                {tContacts('bulkActions.tagsToRemove') || 'Tags to remove'}
              </Label>
              <div
                className="flex flex-wrap gap-2"
                data-testid="selected-remove-tags"
              >
                {selectedTags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="destructive"
                    className="cursor-pointer"
                    onClick={() => handleTagClick(tag)}
                  >
                    {tag}
                    <X size={12} className="ml-1" />
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Available tags to select */}
          {availableTags.length > 0 ? (
            <div className="space-y-2">
              <Label className="text-muted-foreground text-xs">
                {tContacts('bulkActions.selectTagsToRemove') ||
                  'Click tags to select for removal'}
              </Label>
              <div
                className="flex flex-wrap gap-2"
                data-testid="available-remove-tags"
              >
                {availableTags
                  .filter((tag) => !selectedTags.includes(tag))
                  .map((tag) => (
                    <Badge
                      key={tag}
                      variant="outline"
                      className="cursor-pointer hover:bg-destructive/10 hover:border-destructive"
                      onClick={() => handleTagClick(tag)}
                    >
                      {tag}
                    </Badge>
                  ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              {tContacts('bulkActions.noTagsAvailable') ||
                'No tags available to remove'}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUpdating}
            data-testid="bulk-remove-tags-cancel"
          >
            {tCommon('cancel') || 'Cancel'}
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={selectedTags.length === 0 || isUpdating}
            data-testid="bulk-remove-tags-confirm"
          >
            {isUpdating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tContacts('bulkActions.removing') || 'Removing...'}
              </>
            ) : (
              tContacts('bulkActions.removeSelectedTags', {
                count: selectedTags.length,
              }) || `Remove ${selectedTags.length} tag(s)`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default BulkRemoveTagsDialog;
