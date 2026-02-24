/**
 * Hash Utilities Contract
 *
 * Type definitions and interfaces for the hashUtils module.
 * This contract defines the expected behavior for deduplication hash key generation.
 *
 * @module contracts/hash-utils
 */

/**
 * A valid dedupe key is a 16-character lowercase hexadecimal string.
 * Generated from SHA-256 hash truncated to first 16 characters.
 */
export type DedupeKey = string & { readonly __brand: 'DedupeKey' };

/**
 * Input normalization options for hash generation.
 */
export interface NormalizationOptions {
  /** Convert to lowercase (default: true) */
  lowercase?: boolean;
  /** Trim whitespace (default: true) */
  trim?: boolean;
  /** Collapse multiple spaces to single space (default: true) */
  collapseWhitespace?: boolean;
}

/**
 * Hash generation utilities for deduplication.
 */
export interface IHashUtils {
  /**
   * Generate a dedupe key from normalized input string.
   *
   * @param input - String to hash (will be normalized)
   * @param options - Normalization options
   * @returns 16-character lowercase hex string
   *
   * @example
   * generateDedupeKey('John Doe') // => 'a1b2c3d4e5f6a7b8'
   */
  generateDedupeKey(input: string, options?: NormalizationOptions): string;

  /**
   * Generate a primary dedupe key from contact name and email.
   *
   * @param firstName - Contact's first name
   * @param lastName - Contact's last name
   * @param email - Contact's primary email (optional)
   * @returns 16-character lowercase hex string
   *
   * @example
   * generatePrimaryDedupeKey('John', 'Doe', 'john@example.com')
   */
  generatePrimaryDedupeKey(firstName: string, lastName: string, email?: string): string;

  /**
   * Validate that a string is a valid dedupe key format.
   *
   * @param key - String to validate
   * @returns true if valid 16-char lowercase hex, false otherwise
   *
   * @example
   * isValidDedupeKey('a1b2c3d4e5f6a7b8') // => true
   * isValidDedupeKey('invalid') // => false
   */
  isValidDedupeKey(key: string): key is string;

  /**
   * Normalize an email address for hashing.
   *
   * @param email - Raw email address
   * @returns Normalized email (lowercase, trimmed)
   */
  normalizeEmail(email: string): string;

  /**
   * Normalize a phone number for hashing.
   *
   * @param phone - Raw phone number
   * @returns Normalized phone (digits only)
   */
  normalizePhone(phone: string): string;
}

/**
 * Hash generation result with metadata.
 */
export interface HashGenerationResult {
  /** Generated hash key */
  key: string;
  /** Normalized input used for hashing */
  normalizedInput: string;
  /** Original input before normalization */
  originalInput: string;
}
