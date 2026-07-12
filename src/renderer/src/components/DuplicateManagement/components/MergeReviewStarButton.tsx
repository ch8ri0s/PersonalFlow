// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import { FaStar, FaRegStar } from 'react-icons/fa';

interface MergeReviewStarButtonProps {
  isStarred: boolean;
  ariaLabel: string;
  onToggle: () => void;
  testId?: string;
}

/**
 * Icon-only star toggle used by `MergeReviewFieldRow` to let a user mark
 * one value of a multi-value field (emails, phones, tags) as the pinned
 * "primary" pick (Story 52.6). Backed by a real `<button>` so Tab/Enter/
 * Space work natively; the explicit `onKeyDown` additionally
 * `preventDefault()`s Enter/Space so the toggle fires exactly once even in
 * DOM environments (e.g. some jsdom/happy-dom versions) that don't
 * synthesize a `click` from a button's default keyboard activation.
 */
export const MergeReviewStarButton: React.FC<MergeReviewStarButtonProps> = ({
  isStarred,
  ariaLabel,
  onToggle,
  testId,
}) => {
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onToggle();
      }
    },
    [onToggle]
  );

  return (
    <button
      type="button"
      onClick={onToggle}
      onKeyDown={handleKeyDown}
      aria-pressed={isStarred}
      aria-label={ariaLabel}
      data-testid={testId}
      className={`inline-flex h-6 w-6 items-center justify-center rounded focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 ${
        isStarred
          ? 'text-warning-500 dark:text-warning-400'
          : 'text-muted-foreground hover:text-warning-500 dark:hover:text-warning-400'
      }`}
    >
      {isStarred ? (
        <FaStar className="h-4 w-4" aria-hidden="true" />
      ) : (
        <FaRegStar className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
};
