// SPDX-License-Identifier: EUPL-1.2
/**
 * TagBadge Component (Feature: 006-contact-details-page)
 *
 * Displays a tag with optional removal capability
 */

import React from 'react';
import { X, Loader2 } from 'lucide-react';
import { Badge } from '../../../ui';
import { cn } from '../../../utils/cn';

interface TagBadgeProps {
  /** Tag text */
  tag: string;
  /** Enable removal (shows X button) */
  removable?: boolean;
  /** Callback when remove is clicked */
  onRemove?: (tag: string) => void;
  /** Is removal in progress */
  isRemoving?: boolean;
  /** Additional className */
  className?: string;
  /** Test ID prefix */
  testId?: string;
}

export const TagBadge: React.FC<TagBadgeProps> = ({
  tag,
  removable = false,
  onRemove,
  isRemoving = false,
  className,
  testId,
}) => {
  const handleRemove = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isRemoving && onRemove) {
      onRemove(tag);
    }
  };

  return (
    <Badge
      variant="secondary"
      className={cn(
        'inline-flex items-center gap-1 pr-1',
        removable && 'pr-0.5',
        className
      )}
      data-testid={testId || `tag-badge-${tag}`}
    >
      <span>{tag}</span>
      {removable && (
        <button
          onClick={handleRemove}
          disabled={isRemoving}
          className={cn(
            'ml-0.5 rounded-full p-0.5 hover:bg-muted-foreground/20 transition-colors',
            'focus:outline-none focus:ring-1 focus:ring-ring',
            isRemoving && 'cursor-not-allowed opacity-50'
          )}
          aria-label={`Remove ${tag} tag`}
          data-testid={`${testId || `tag-badge-${tag}`}-remove`}
        >
          {isRemoving ? (
            <Loader2
              className="h-3 w-3 animate-spin"
              data-testid="tag-badge-loading"
            />
          ) : (
            <X className="h-3 w-3" />
          )}
        </button>
      )}
    </Badge>
  );
};
