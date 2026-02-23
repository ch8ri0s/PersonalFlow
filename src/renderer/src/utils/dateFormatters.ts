// SPDX-License-Identifier: EUPL-1.2
/**
 * Date Formatting Utilities
 *
 * Provides functions for formatting dates in human-readable formats,
 * particularly relative time display (e.g., "2 hours ago", "Yesterday").
 */

/**
 * Format a date as relative time (e.g., "2 hours ago", "Yesterday")
 *
 * @param dateInput - ISO date string, Date object, or timestamp
 * @returns Human-readable relative time string
 */
export function formatRelativeTime(
  dateInput: string | Date | number | null | undefined
): string {
  if (!dateInput) return '';

  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);

  // Handle invalid dates
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const diffMs = now.getTime() - date.getTime();

  // Handle future dates
  if (diffMs < 0) return 'In the future';

  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffSecs < 60) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;

  // Fall back to localized date format for older dates
  return date.toLocaleDateString();
}

/**
 * Format a date as a short date string
 *
 * @param dateInput - ISO date string, Date object, or timestamp
 * @returns Short date string (e.g., "Feb 7, 2026")
 */
export function formatShortDate(
  dateInput: string | Date | number | null | undefined
): string {
  if (!dateInput) return '';

  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);

  // Handle invalid dates
  if (isNaN(date.getTime())) return '';

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
