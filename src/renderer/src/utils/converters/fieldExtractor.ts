// SPDX-License-Identifier: EUPL-1.2
/**
 * Field extraction utilities for suggestion data conversion
 * Extracted to reduce complexity in suggestionDataConverter.ts
 */

/**
 * Gets a nested value from an object using dot notation
 */
function getNestedValue(obj: any, path: string): any {
  if (!obj || !path) return undefined;

  return path.split('.').reduce((current, key) => {
    return current && current[key] !== undefined ? current[key] : undefined;
  }, obj);
}

/**
 * Extracts a field value using multiple possible field paths
 */
export function extractField(data: any, fieldPaths: string[]): any {
  if (!data) return undefined;

  for (const path of fieldPaths) {
    const value = getNestedValue(data, path);
    if (value !== undefined && value !== null && value !== '') {
      return value;
    }
  }

  return undefined;
}

/**
 * Parses a full name into first and last name components
 */
export function parseFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  if (!fullName || typeof fullName !== 'string') {
    return { firstName: '', lastName: '' };
  }

  const parts = fullName.trim().split(/\s+/);

  if (parts.length === 0) {
    return { firstName: '', lastName: '' };
  }

  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }

  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}
