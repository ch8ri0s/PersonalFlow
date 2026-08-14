// SPDX-License-Identifier: EUPL-1.2
/**
 * DedupeKey Validation Schemas
 *
 * Zod schemas for validating dedupe key formats used in the
 * hash-based deduplication system.
 *
 * @module schemas/DedupeKeySchemas
 * @see specs/009-dedup-improvements/data-model.md
 */

import { z } from 'zod';

// ============================================================================
// Core Dedupe Key Validation
// ============================================================================

/**
 * Valid dedupe key: 16-character lowercase hexadecimal string
 * Generated from SHA-256 hash truncated to first 16 characters
 */
export const DedupeKeySchema = z
  .string()
  .regex(
    /^[a-f0-9]{16}$/,
    'Invalid dedupe key format: must be 16 lowercase hex characters'
  );

/**
 * Optional dedupe key (can be empty string or undefined)
 */
export const OptionalDedupeKeySchema = z
  .union([DedupeKeySchema, z.literal('')])
  .optional();

/**
 * Array of dedupe keys (e.g., for email_keys or phone_keys)
 */
export const DedupeKeyArraySchema = z
  .array(DedupeKeySchema)
  .optional()
  .default([]);

// ============================================================================
// Contact Dedupe Properties Schema
// ============================================================================

/**
 * Dedupe properties stored in entity.properties.dedupe_keys
 */
export const ContactDedupePropertiesSchema = z.object({
  /** SHA-256 hash (16 chars) of primary identifier (email + phone) */
  primary_key: OptionalDedupeKeySchema,
  /** Array of SHA-256 hashes for each normalized email */
  email_keys: DedupeKeyArraySchema,
  /** Array of SHA-256 hashes for each normalized phone */
  phone_keys: DedupeKeyArraySchema,
  /** SHA-256 (16 hex) of the canonical LinkedIn URL ('' when no profile URL) */
  linkedin_url_key: OptionalDedupeKeySchema,
  /** ISO8601 timestamp when keys were generated */
  generated_at: z.string().datetime().optional(),
});

// ============================================================================
// Dedupe Key Type Literal (for SQL safety)
// ============================================================================

/**
 * Literal type for array key types - prevents SQL injection via type narrowing
 * @see FR-007 in spec.md
 */
export const DedupeKeyTypeSchema = z.enum(['email_keys', 'phone_keys']);

export type DedupeKeyType = z.infer<typeof DedupeKeyTypeSchema>;

// ============================================================================
// Validation Functions
// ============================================================================

/**
 * Validate that a string is a valid dedupe key format
 */
export function isValidDedupeKey(key: string): boolean {
  const result = DedupeKeySchema.safeParse(key);
  return result.success;
}

/**
 * Validate an array of dedupe keys
 */
export function areValidDedupeKeys(keys: string[]): boolean {
  if (!Array.isArray(keys)) return false;
  return keys.every(isValidDedupeKey);
}

/**
 * Validate dedupe key type (SQL-safe column name)
 */
export function isValidDedupeKeyType(
  keyType: string
): keyType is DedupeKeyType {
  const result = DedupeKeyTypeSchema.safeParse(keyType);
  return result.success;
}

/**
 * Validate contact dedupe properties structure
 */
export function validateContactDedupeProperties(props: unknown): {
  valid: boolean;
  errors: string[];
} {
  const result = ContactDedupePropertiesSchema.safeParse(props);

  if (result.success) {
    return { valid: true, errors: [] };
  }

  return {
    valid: false,
    errors: result.error.issues.map((issue) => issue.message),
  };
}

// ============================================================================
// Type Exports
// ============================================================================

export type DedupeKey = z.infer<typeof DedupeKeySchema>;
export type ContactDedupeProperties = z.infer<
  typeof ContactDedupePropertiesSchema
>;
