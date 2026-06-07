// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge Modal Helpers
 *
 * Utility functions for merge modal UI components.
 * Shared field helpers live in `./mergeFieldHelpers` and are re-exported
 * here to preserve the existing public import path.
 */

export {
  formatDate,
  getFieldIcon,
  getFieldValue,
} from './mergeFieldHelpers';

/**
 * Fields that can be merged between contacts
 */
export const MERGE_FIELDS = [
  'name',
  'email',
  'phone',
  'company',
  'linkedin',
  'notes',
] as const;

export type MergeField = (typeof MERGE_FIELDS)[number];
