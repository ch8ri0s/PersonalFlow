// SPDX-License-Identifier: EUPL-1.2
/**
 * Get user initials from a display name.
 * Returns "U" for empty/whitespace-only names, first+last initials for multi-word names,
 * or first character for single-word names.
 */
export function getInitials(name: string): string {
  if (!name || !name.trim()) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return parts[0][0].toUpperCase();
}
