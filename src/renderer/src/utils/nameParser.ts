// SPDX-License-Identifier: EUPL-1.2
/**
 * Name parsing utility for search-to-create flow.
 * Parses a search term into first and last name components.
 */

export interface ParsedName {
  firstName: string;
  lastName: string;
}

/**
 * Parse a search term into first and last name components.
 *
 * @param searchTerm - The search input to parse
 * @returns ParsedName object with firstName and lastName
 *
 * @example
 * parseNameFromSearch("John") // { firstName: "John", lastName: "" }
 * parseNameFromSearch("John Smith") // { firstName: "John", lastName: "Smith" }
 * parseNameFromSearch("Mary Jane Watson") // { firstName: "Mary", lastName: "Jane Watson" }
 * parseNameFromSearch("  ") // { firstName: "", lastName: "" }
 */
export function parseNameFromSearch(searchTerm: string): ParsedName {
  const trimmed = searchTerm.trim();

  if (!trimmed) {
    return { firstName: '', lastName: '' };
  }

  // Split on whitespace (handles multiple spaces, tabs, etc.)
  const parts = trimmed.split(/\s+/);

  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }

  // First word is first name, rest is last name
  const [firstName, ...lastParts] = parts;
  return {
    firstName,
    lastName: lastParts.join(' '),
  };
}
