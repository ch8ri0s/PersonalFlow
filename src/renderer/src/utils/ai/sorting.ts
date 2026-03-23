// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Sorting Utilities
 *
 * Functions for sorting AI suggestions by confidence and other criteria.
 */

import type { WithConfidence } from '../../types/ai-confidence';

/**
 * Sort items by confidence score
 *
 * @param items - Array of items with confidence scores
 * @param direction - 'desc' for highest first (default), 'asc' for lowest first
 */
export function sortByConfidence<T extends WithConfidence>(
  items: T[],
  direction: 'asc' | 'desc' = 'desc'
): T[] {
  return [...items].sort((a, b) =>
    direction === 'desc'
      ? b.confidence - a.confidence
      : a.confidence - b.confidence
  );
}

/**
 * Sort types for AI suggestion lists
 */
export type SortType = 'confidence' | 'date' | 'type' | 'name';

/**
 * Sort direction
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Sort configuration
 */
export interface SortConfig {
  type: SortType;
  direction: SortDirection;
}

/**
 * Default sort configuration
 */
export const DEFAULT_SORT_CONFIG: SortConfig = {
  type: 'confidence',
  direction: 'desc',
};

/**
 * Generic sorter for AI suggestions with multiple sort options
 */
export function sortItems<T extends Record<string, any>>(
  items: T[],
  config: SortConfig
): T[] {
  const sorted = [...items];

  sorted.sort((a, b) => {
    let comparison = 0;

    switch (config.type) {
      case 'confidence':
        comparison = (a.confidence || 0) - (b.confidence || 0);
        break;
      case 'date':
        comparison =
          new Date(a.createdAt || 0).getTime() -
          new Date(b.createdAt || 0).getTime();
        break;
      case 'type':
        comparison = (a.type || '').localeCompare(b.type || '');
        break;
      case 'name':
        comparison = (a.name || '').localeCompare(b.name || '');
        break;
      default:
        comparison = 0;
    }

    return config.direction === 'desc' ? -comparison : comparison;
  });

  return sorted;
}
