// SPDX-License-Identifier: EUPL-1.2
/**
 * Hash Utilities for Deduplication
 *
 * Provides SHA-256 hash generation for dedupe key creation.
 * Hashes are truncated to 16 hex characters for storage efficiency
 * while maintaining negligible collision probability.
 *
 * @module utils/hashUtils
 * @see specs/008-golden-record-hash/research.md for algorithm decisions
 */

import { createHash } from 'node:crypto';

/**
 * Length of truncated hash (16 hex chars = 64 bits)
 * Provides 1 in 2^64 collision probability - more than sufficient for CRM scale
 */
const HASH_LENGTH = 16;

/**
 * Delimiter used to separate values in composite keys
 */
const KEY_DELIMITER = '|';

/**
 * Generate a SHA-256 hash truncated to 16 hex characters
 *
 * @param value - The normalized value to hash
 * @returns 16-character lowercase hex string, or empty string if value is empty
 *
 * @example
 * ```typescript
 * generateDedupeKey('john@example.com'); // 'a1b2c3d4e5f6g7h8'
 * generateDedupeKey(''); // ''
 * ```
 */
export function generateDedupeKey(value: string): string {
  if (!value || typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  return createHash('sha256')
    .update(trimmed)
    .digest('hex')
    .slice(0, HASH_LENGTH);
}

/**
 * Generate a primary composite dedupe key from email and phone
 *
 * Combines normalized email and phone with a delimiter before hashing.
 * If either value is missing, returns empty string (no partial primary keys).
 *
 * @param email - Normalized email address
 * @param phone - Normalized phone number
 * @returns 16-character lowercase hex string, or empty string if either input is missing
 *
 * @example
 * ```typescript
 * generatePrimaryDedupeKey('john@example.com', '+15551234567'); // 'x1y2z3...'
 * generatePrimaryDedupeKey('john@example.com', ''); // '' (no partial keys)
 * ```
 */
export function generatePrimaryDedupeKey(email: string, phone: string): string {
  const normalizedEmail = email?.trim() || '';
  const normalizedPhone = phone?.trim() || '';

  // Primary key requires both email and phone
  if (!normalizedEmail || !normalizedPhone) {
    return '';
  }

  const composite = `${normalizedEmail}${KEY_DELIMITER}${normalizedPhone}`;
  return generateDedupeKey(composite);
}

/**
 * Generate hash keys for an array of values
 *
 * Filters out empty values and duplicates before hashing.
 *
 * @param values - Array of normalized values to hash
 * @returns Array of unique 16-character hex hashes
 *
 * @example
 * ```typescript
 * generateDedupeKeys(['john@example.com', 'jane@example.com']);
 * // ['hash1', 'hash2']
 *
 * generateDedupeKeys(['john@example.com', '', 'john@example.com']);
 * // ['hash1'] (empty filtered, duplicate removed)
 * ```
 */
export function generateDedupeKeys(values: string[]): string[] {
  if (!Array.isArray(values)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const hash = generateDedupeKey(value);
    if (hash && !seen.has(hash)) {
      seen.add(hash);
      result.push(hash);
    }
  }

  return result;
}

/**
 * Validate that a string is a valid dedupe key format
 *
 * @param key - String to validate
 * @returns True if key is exactly 16 lowercase hex characters
 *
 * @example
 * ```typescript
 * isValidDedupeKey('a1b2c3d4e5f6a7b8'); // true
 * isValidDedupeKey('invalid'); // false
 * isValidDedupeKey('A1B2C3D4E5F6A7B8'); // false (uppercase)
 * ```
 */
export function isValidDedupeKey(key: string): boolean {
  if (!key || typeof key !== 'string') {
    return false;
  }

  return /^[a-f0-9]{16}$/.test(key);
}

/**
 * Validate an array of dedupe keys
 *
 * @param keys - Array of keys to validate
 * @returns True if all keys are valid dedupe key format
 */
export function areValidDedupeKeys(keys: string[]): boolean {
  if (!Array.isArray(keys)) {
    return false;
  }

  return keys.every(isValidDedupeKey);
}
