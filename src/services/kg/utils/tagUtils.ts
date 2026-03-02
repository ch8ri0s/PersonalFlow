// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Utilities
 * Shared utility functions for tag operations across the KG service layer.
 */

/**
 * 10-color palette for deterministic tag coloring.
 * Color is selected by summing character codes of the tag name modulo palette length.
 */
const TAG_COLORS = [
  '#FF6B6B',
  '#4ECDC4',
  '#45B7D1',
  '#96CEB4',
  '#FFEAA7',
  '#DDA0DD',
  '#98D8C8',
  '#F7DC6F',
  '#BB8FCE',
  '#85C1E9',
];

/**
 * Generate a deterministic color for a tag based on its name.
 * Uses charCodeAt sum hash over a 10-color palette.
 */
export function generateTagColor(tagName: string): string {
  const index =
    tagName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) %
    TAG_COLORS.length;
  return TAG_COLORS[index];
}

/**
 * Sanitize a list of tag names:
 * - Trim whitespace from each tag name
 * - Filter out empty strings and whitespace-only values
 * - Case-insensitive deduplication (first occurrence's casing wins)
 */
export function sanitizeTagList(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const tag of tags) {
    const trimmed = tag.trim();
    if (trimmed === '') continue;

    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;

    seen.add(lower);
    result.push(trimmed);
  }

  return result;
}
