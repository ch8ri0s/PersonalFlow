// SPDX-License-Identifier: EUPL-1.2
/**
 * Format a date string to a localized string
 */
export const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  return date.toLocaleString();
};
