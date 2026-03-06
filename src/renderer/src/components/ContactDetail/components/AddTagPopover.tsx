// SPDX-License-Identifier: EUPL-1.2
/**
 * AddTagPopover Component (Feature: 006-contact-details-page)
 *
 * Popover for adding tags to a contact with:
 * - Search/filter existing tags
 * - Create new tags
 * - Select from available tags
 */

import React, { useState, useCallback, useMemo } from 'react';
import { Plus, X, Check, Loader2 } from 'lucide-react';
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
  <div className="max-h-40 overflow-y-auto space-y-1">
    {isLoadingTags ? (
      <div className="flex items-center justify-center py-4 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin mr-2" />
        <span className="text-xs">{t('common.loading')}</span>
      </div>
    ) : filteredTags.length > 0 ? (
      filteredTags.map((tag) => (
        <button
          key={tag}
          onClick={() => onAddTag(tag)}
          disabled={isUpdating}
          className="w-full flex items-center justify-between px-2 py-1.5 text-sm rounded hover:bg-muted transition-colors disabled:opacity-50"
          data-testid={`tag-option-${tag}`}
        >
          <span>{tag}</span>
          {isUpdating ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Check className="h-3 w-3 opacity-0 group-hover:opacity-100" />
          )}
        </button>
      ))
    ) : searchValue && !canCreateNewTag ? (
      <p className="text-xs text-muted-foreground text-center py-2">
        {t('tags.alreadyAdded')}
      </p>
    ) : !searchValue ? (
      <p className="text-xs text-muted-foreground text-center py-2">
        {t('tags.noTagsAvailable')}
      </p>
    ) : null}
  </div>
);

interface AddTagPopoverProps {
  /** Contact ID to add tags to */
  contactId: string;
  /** Current tags on the contact */
  currentTags: string[];
  /** Callback when tags are updated */
  onTagsUpdated?: (tags: string[]) => void;
  /** Translation function */
  t: (key: string) => string;
}

export const AddTagPopover: React.FC<AddTagPopoverProps> = ({
  contactId,
  currentTags,
  onTagsUpdated,
  t,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');

  const { availableTags, isLoadingTags, addTags, isUpdating } =
    useContactTags();

  // Filter tags based on search and exclude already added tags
  const filteredTags = useMemo(() => {
    const lowerSearch = searchValue.toLowerCase().trim();
    const currentTagsLower = new Set(
      currentTags.map((tag) => tag.toLowerCase())
    );

    return availableTags.filter((tag) => {
      const lowerTag = tag.toLowerCase();
      // Exclude already added tags
      if (currentTagsLower.has(lowerTag)) return false;
      // Filter by search term
      if (lowerSearch && !lowerTag.includes(lowerSearch)) return false;
      return true;
    });
  }, [availableTags, currentTags, searchValue]);

  // Check if search value could be a new tag
  const canCreateNewTag = useMemo(() => {
    if (!searchValue.trim()) return false;
    const lowerSearch = searchValue.toLowerCase().trim();
    // Can't create if it already exists
    const allTagsLower = new Set([
      ...availableTags.map((t) => t.toLowerCase()),
      ...currentTags.map((t) => t.toLowerCase()),
    ]);
    return !allTagsLower.has(lowerSearch);
  }, [searchValue, availableTags, currentTags]);

  const handleAddTag = useCallback(
    async (tag: string) => {
      try {
        await addTags(contactId, [tag]);
        onTagsUpdated?.([...currentTags, tag]);
        setSearchValue('');
      } catch {
        // Error handled by hook
      }
    },
    [contactId, currentTags, addTags, onTagsUpdated]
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

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger>
        <Button
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs"
          data-testid="add-tag-trigger"
        >
          <Plus className="h-3 w-3 mr-1" />
          {t('tags.addTag')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <div className="space-y-3">
          {/* Search Input */}
          <div className="relative">
            <Input
              placeholder={t('tags.searchOrCreate')}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              onKeyDown={handleKeyDown}
              className="h-8 text-sm pr-8"
              data-testid="tag-search-input"
              autoFocus
            />
            {searchValue && (
              <button
                onClick={() => setSearchValue('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                type="button"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Available Tags List */}
          <TagListSection
            isLoadingTags={isLoadingTags}
            filteredTags={filteredTags}
            searchValue={searchValue}
            canCreateNewTag={canCreateNewTag}
            isUpdating={isUpdating}
            onAddTag={handleAddTag}
            t={t}
          />

          {/* Create New Tag Option */}
          {canCreateNewTag && (
            <div className="pt-2 border-t">
              <button
                onClick={handleCreateAndAddTag}
                disabled={isUpdating}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded bg-primary/10 hover:bg-primary/20 text-primary transition-colors disabled:opacity-50"
                data-testid="create-new-tag"
              >
                {isUpdating ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
                <span>
                  {t('tags.createTag')} <strong>"{searchValue.trim()}"</strong>
                </span>
              </button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
