// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkAddTagsDialog Component
 * Story 1.13: Bulk Operations on Contacts
 *
 * Dialog for adding or removing tags from multiple contacts.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { Tag, Plus, X, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Input,
  Badge,
  RadioGroup,
  RadioGroupItem,
  Label,
} from '../../ui';
import { useTranslation } from '../../hooks';

export type TagOperation = 'add' | 'remove' | 'set';

export interface BulkAddTagsDialogProps {
  /** Whether the dialog is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Number of contacts being updated */
  count: number;
  /** Callback when tags are confirmed */
  onConfirm: (tags: string[], operation: TagOperation) => void;
  /** Whether the operation is in progress */
  isUpdating?: boolean;
  /** Available tags for suggestions */
  availableTags?: string[];
}

export const BulkAddTagsDialog: React.FC<BulkAddTagsDialogProps> = ({
  open,
  onOpenChange,
  count,
  onConfirm,
  isUpdating = false,
  availableTags = [],
}) => {
  const { tContacts, tCommon } = useTranslation();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [operation, setOperation] = useState<TagOperation>('add');

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      setSelectedTags([]);
      setInputValue('');
      setOperation('add');
    }
  }, [open]);

  const handleAddTag = useCallback(() => {
    const trimmedValue = inputValue.trim();
    if (trimmedValue && !selectedTags.includes(trimmedValue)) {
      setSelectedTags((prev) => [...prev, trimmedValue]);
      setInputValue('');
    }
  }, [inputValue, selectedTags]);

  const handleRemoveTag = useCallback((tag: string) => {
    setSelectedTags((prev) => prev.filter((t) => t !== tag));
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddTag();
      }
    },
    [handleAddTag]
  );

  const handleSuggestionClick = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  const handleConfirm = useCallback(() => {
    if (selectedTags.length > 0) {
      onConfirm(selectedTags, operation);
    }
  }, [selectedTags, operation, onConfirm]);

  // Filter suggestions that aren't already selected
  const filteredSuggestions = availableTags.filter(
    (tag) =>
      !selectedTags.includes(tag) &&
      tag.toLowerCase().includes(inputValue.toLowerCase())
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="bulk-add-tags-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-5 w-5" />
            {tContacts('bulkActions.updateTagsTitle') || 'Update Tags'}
          </DialogTitle>
          <DialogDescription>
            {tContacts('bulkActions.updateTagsDescription', { count }) ||
              `Update tags for ${count} selected contacts.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Operation selector */}
          <div className="space-y-2">
            <Label>
              {tContacts('bulkActions.tagOperation') || 'Operation'}
            </Label>
            <RadioGroup
              value={operation}
              onValueChange={(value: string) =>
                setOperation(value as TagOperation)
              }
              className="flex gap-4"
              data-testid="tag-operation-selector"
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="add" id="op-add" />
                <Label htmlFor="op-add" className="cursor-pointer">
                  {tContacts('bulkActions.tagOperationAdd') || 'Add tags'}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="remove" id="op-remove" />
                <Label htmlFor="op-remove" className="cursor-pointer">
                  {tContacts('bulkActions.tagOperationRemove') || 'Remove tags'}
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="set" id="op-set" />
                <Label htmlFor="op-set" className="cursor-pointer">
                  {tContacts('bulkActions.tagOperationSet') || 'Replace all'}
                </Label>
              </div>
            </RadioGroup>
          </div>

          {/* Tag input */}
          <div className="space-y-2">
            <Label htmlFor="tag-input">
              {tContacts('bulkActions.enterTags') || 'Enter tags'}
            </Label>
            <div className="flex gap-2">
              <Input
                id="tag-input"
                value={inputValue}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setInputValue(e.target.value)
                }
                onKeyDown={handleKeyDown}
                placeholder={
                  tContacts('bulkActions.tagPlaceholder') ||
                  'Type a tag name...'
                }
                disabled={isUpdating}
                data-testid="tag-input"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={handleAddTag}
                disabled={!inputValue.trim() || isUpdating}
                data-testid="add-tag-button"
              >
                <Plus size={16} />
              </Button>
            </div>
          </div>

          {/* Selected tags */}
          {selectedTags.length > 0 && (
            <div className="space-y-2">
              <Label>
                {tContacts('bulkActions.selectedTags') || 'Selected tags'}
              </Label>
              <div className="flex flex-wrap gap-2" data-testid="selected-tags">
                {selectedTags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="secondary"
                    className="cursor-pointer hover:bg-destructive/20"
                    onClick={() => handleRemoveTag(tag)}
                  >
                    {tag}
                    <X size={12} className="ml-1" />
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Tag suggestions */}
          {filteredSuggestions.length > 0 && (
            <div className="space-y-2">
              <Label className="text-muted-foreground text-xs">
                {tContacts('bulkActions.suggestions') || 'Suggestions'}
              </Label>
              <div
                className="flex flex-wrap gap-2"
                data-testid="tag-suggestions"
              >
                {filteredSuggestions.slice(0, 10).map((tag) => (
                  <Badge
                    key={tag}
                    variant="outline"
                    className="cursor-pointer hover:bg-primary/10"
                    onClick={() => handleSuggestionClick(tag)}
                  >
                    <Plus size={10} className="mr-1" />
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isUpdating}
            data-testid="bulk-tags-cancel"
          >
            {tCommon('cancel') || 'Cancel'}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={selectedTags.length === 0 || isUpdating}
            data-testid="bulk-tags-confirm"
          >
            {isUpdating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {tContacts('bulkActions.updating') || 'Updating...'}
              </>
            ) : (
              tContacts('bulkActions.applyTags') || 'Apply Tags'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default BulkAddTagsDialog;
