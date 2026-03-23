// SPDX-License-Identifier: EUPL-1.2
/**
 * TagsDisplay Component (Feature: 006-contact-details-page)
 *
 * Displays contact tags with add/remove functionality
 */

import React, { useState, useCallback } from 'react';
import { TagBadge } from './TagBadge';
import { AddTagPopover } from './AddTagPopover';
import { useContactTags } from '../../../hooks';

interface TagsDisplayProps {
  /** Contact ID */
  contactId: string;
  /** Current tags */
  tags: string[];
  /** Allow editing (add/remove) */
  editable?: boolean;
  /** Callback when tags change */
  onTagsChange?: (tags: string[]) => void;
  /** Translation function */
  t: (key: string) => string;
}

export const TagsDisplay: React.FC<TagsDisplayProps> = ({
  contactId,
  tags,
  editable = true,
  onTagsChange,
  t,
}) => {
  const [removingTag, setRemovingTag] = useState<string | null>(null);
  const { removeTags } = useContactTags();

  const handleRemoveTag = useCallback(
    async (tag: string) => {
      setRemovingTag(tag);
      try {
        await removeTags(contactId, [tag]);
        const newTags = tags.filter((t) => t !== tag);
        onTagsChange?.(newTags);
      } catch {
        // Error handled by hook
      } finally {
        setRemovingTag(null);
      }
    },
    [contactId, tags, removeTags, onTagsChange]
  );

  const handleTagsUpdated = useCallback(
    (newTags: string[]) => {
      onTagsChange?.(newTags);
    },
    [onTagsChange]
  );

  if (!tags.length && !editable) {
    return null;
  }

  return (
    <div data-testid="contact-tags-display">
      <p className="text-sm font-medium text-muted-foreground mb-2">
        {t('contacts.tags')}
      </p>
      <div className="flex flex-wrap gap-2" data-testid="contact-tags-list">
        {tags.map((tag) => (
          <TagBadge
            key={tag}
            tag={tag}
            removable={editable}
            onRemove={handleRemoveTag}
            isRemoving={removingTag === tag}
            testId={`contact-tag-${tag}`}
          />
        ))}
        {editable && (
          <AddTagPopover
            contactId={contactId}
            currentTags={tags}
            onTagsUpdated={handleTagsUpdated}
            t={t}
          />
        )}
      </div>
    </div>
  );
};
