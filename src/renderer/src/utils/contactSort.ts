// SPDX-License-Identifier: EUPL-1.2
import { logger } from './logger';
/**
 * Contact table sorting utilities
 */

// Sort direction
export type SortDirection = 'asc' | 'desc';

// Contact sort field
export type ContactSortField =
  | 'name'
  | 'email'
  | 'company'
  | 'updated_at'
  | 'last_contacted'
  | 'tags';

// Sort state
export interface SortState {
  field: ContactSortField;
  direction: SortDirection;
}

// Default sort state
export const DEFAULT_SORT: SortState = {
  field: 'updated_at',
  direction: 'desc',
};

// Local storage key for sort preference
const SORT_STORAGE_KEY = 'personalflow-contact-sort';

/**
 * Get stored sort preferences
 */
export function getStoredSort(): SortState | null {
  try {
    const sortJson = localStorage.getItem(SORT_STORAGE_KEY);
    if (!sortJson) return null;

    const sort = JSON.parse(sortJson);
    if (sort && sort.field && sort.direction) {
      return sort as SortState;
    }

    return null;
  } catch (e) {
    logger.error('Error reading sort preferences', { error: e });
    return null;
  }
}

/**
 * Store sort preferences
 */
export function storeSort(sort: SortState): void {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(sort));
  } catch (e) {
    logger.error('Error storing sort preferences', { error: e });
  }
}

/**
 * Get header label for sort field
 */
export function getSortFieldLabel(field: ContactSortField): string {
  switch (field) {
    case 'name':
      return 'Name';
    case 'email':
      return 'Email';
    case 'company':
      return 'Company';
    case 'updated_at':
      return 'Updated';
    case 'last_contacted':
      return 'Last Contacted';
    case 'tags':
      return 'Tags';
    default:
      return 'Unknown';
  }
}

/**
 * Get sort icon based on direction
 */
export function getSortDirectionIcon(direction: SortDirection): string {
  return direction === 'asc' ? '↑' : '↓';
}

/**
 * Toggle sort direction
 */
export function toggleSortDirection(direction: SortDirection): SortDirection {
  return direction === 'asc' ? 'desc' : 'asc';
}

/**
 * Get sort label
 */
export function getSortLabel(sort: SortState): string {
  const fieldLabel = getSortFieldLabel(sort.field);
  const directionLabel = sort.direction === 'asc' ? 'ascending' : 'descending';

  return `${fieldLabel} (${directionLabel})`;
}

/**
 * Get sort display
 */
export function getSortDisplay(sort: SortState): string {
  const fieldLabel = getSortFieldLabel(sort.field);
  const directionIcon = getSortDirectionIcon(sort.direction);

  return `${fieldLabel} ${directionIcon}`;
}
