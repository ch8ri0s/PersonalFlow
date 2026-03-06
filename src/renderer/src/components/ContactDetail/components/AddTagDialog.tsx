// SPDX-License-Identifier: EUPL-1.2
/**
 * AddTagDialog - Popover for adding tags to any entity (Contact or Company).
 * Used by header "Add Tag" buttons.
 */
import React, { useState, useCallback, useMemo } from 'react';
import { Plus, X, Check, Loader2, Tag as TagIcon } from 'lucide-react';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  Button,
  Input,
} from '../../../ui';
import { useContactTags } from '../../../hooks';

/** Renders the scrollable tag list, loading state, or empty messages. */
const TagListSection: React.FC<{
  isLoadingTags: boolean;
  filteredTags: string[];
  searchValue: string;
  canCreateNewTag: boolean;
  isUpdating: boolean;
  onAddTag: (tag: string) => void;
  t: (key: string) => string;
}> = ({
  isLoadingTags,
  filteredTags,
  searchValue,
  canCreateNewTag,
  isUpdating,
  onAddTag,
  t,
}) => (
  <div className="max-h-60 overflow-y-auto space-y-1">
    {isLoadingTags ? (
      <div className="flex items-center justify-center py-6 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" />
        <span className="text-sm">{t('common.loading')}</span>
      </div>
    ) : filteredTags.length > 0 ? (
      filteredTags.map((tag) => (
        <button
          key={tag}
          onClick={() => onAddTag(tag)}
          disabled={isUpdating}
          className="w-full flex items-center justify-between px-3 py-2 text-sm rounded-md hover:bg-muted transition-colors disabled:opacity-50"
          data-testid={`tag-dialog-option-${tag}`}
        >
          <span>{tag}</span>
          {isUpdating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100" />
          )}
        </button>
      ))
    ) : searchValue && !canCreateNewTag ? (
      <p className="text-sm text-muted-foreground text-center py-4">
        {t('tags.alreadyAdded')}
      </p>
    ) : !searchValue ? (
      <p className="text-sm text-muted-foreground text-center py-4">
        {t('tags.noTagsAvailable')}
      </p>
    ) : null}
  </div>
);

interface AddTagDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityId: string;
  currentTags: string[];
  onTagsUpdated?: (tags: string[]) => void;
  t: (key: string) => string;
  trigger?: React.ReactNode;
}

export const AddTagDialog: React.FC<AddTagDialogProps> = ({
  open,
  onOpenChange,
  entityId,
  currentTags,
  onTagsUpdated,
  t,
  trigger,
}) => {
  const [searchValue, setSearchValue] = useState('');
  const { availableTags, isLoadingTags, addTags, isUpdating } =
    useContactTags();

  const filteredTags = useMemo(() => {
    const lowerSearch = searchValue.toLowerCase().trim();
    const currentTagsLower = new Set(
      currentTags.map((tag) => tag.toLowerCase())
    );
    return availableTags.filter((tag) => {
      const lowerTag = tag.toLowerCase();
      if (currentTagsLower.has(lowerTag)) return false;
      if (lowerSearch && !lowerTag.includes(lowerSearch)) return false;
      return true;
    });
  }, [availableTags, currentTags, searchValue]);

  const canCreateNewTag = useMemo(() => {
    if (!searchValue.trim()) return false;
    const lowerSearch = searchValue.toLowerCase().trim();
    const allTagsLower = new Set([
      ...availableTags.map((tag) => tag.toLowerCase()),
      ...currentTags.map((tag) => tag.toLowerCase()),
    ]);
    return !allTagsLower.has(lowerSearch);
  }, [searchValue, availableTags, currentTags]);

  const handleAddTag = useCallback(
    async (tag: string) => {
      try {
        await addTags(entityId, [tag]);
        onTagsUpdated?.([...currentTags, tag]);
        setSearchValue('');
      } catch {
        /* Error handled by hook */
      }
    },
    [entityId, currentTags, addTags, onTagsUpdated]
  );

  const handleCreateAndAddTag = useCallback(async () => {
    const newTag = searchValue.trim();
    if (!newTag) return;
    await handleAddTag(newTag);
  }, [searchValue, handleAddTag]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && canCreateNewTag) {
        e.preventDefault();
        handleCreateAndAddTag();
      }
    },
    [canCreateNewTag, handleCreateAndAddTag]
  );

  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      if (!newOpen) setSearchValue('');
      onOpenChange(newOpen);
    },
    [onOpenChange]
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger>
        {trigger || (
          <Button
            variant="outline"
            size="sm"
            data-testid="contact-add-tag-button"
          >
            <TagIcon className="mr-2 h-4 w-4" />
            {t('contacts.addTag')}
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 p-3"
        data-testid="add-tag-dialog"
      >
        <div className="space-y-3">
          <div className="relative">
            <Input
              placeholder={t('tags.searchOrCreate')}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              onKeyDown={handleKeyDown}
              className="pr-8"
              data-testid="tag-dialog-search-input"
              autoFocus
            />
            {searchValue && (
              <button
                onClick={() => setSearchValue('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <TagListSection
            isLoadingTags={isLoadingTags}
            filteredTags={filteredTags}
            searchValue={searchValue}
            canCreateNewTag={canCreateNewTag}
            isUpdating={isUpdating}
            onAddTag={handleAddTag}
            t={t}
          />
          {canCreateNewTag && (
            <div className="pt-2 border-t">
              <button
                onClick={handleCreateAndAddTag}
                disabled={isUpdating}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md bg-primary/10 hover:bg-primary/20 text-primary transition-colors disabled:opacity-50"
                data-testid="tag-dialog-create-new"
              >
                {isUpdating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>
                  {t('tags.createTag')}{' '}
                  <strong>&ldquo;{searchValue.trim()}&rdquo;</strong>
                </span>
              </button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
