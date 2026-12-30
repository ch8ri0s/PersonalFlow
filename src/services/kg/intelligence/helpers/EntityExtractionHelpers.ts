// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityExtractionHelpers - Helper functions for entity extraction
 * Extracted from EntityExtractionService to reduce file size
 */

/**
 * Check if a name is a valid person name
 */
export function isValidPersonName(name: string, skipWords: string[]): boolean {
  return !skipWords.some((word) => name.includes(word));
}
