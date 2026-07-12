// SPDX-License-Identifier: EUPL-1.2
/**
 * Zod Schemas for Deduplication
 *
 * Provides runtime validation schemas for dedupe key types.
 * Used for IPC validation and data integrity checks.
 *
 * @module deduplication/schemas
 * @see specs/008-golden-record-hash/data-model.md for type definitions
 */

import { z } from 'zod';

// ============================================================================
// Dedupe Key Schemas
// ============================================================================

/**
 * Schema for a single dedupe key (16-char lowercase hex)
 */
export const DedupeKeySchema = z
  .string()
  .length(16)
  .regex(/^[a-f0-9]+$/, {
    message: 'Dedupe key must be 16 lowercase hex characters',
  });

/**
 * Schema for the complete dedupe key set
 */
export const DedupeKeySetSchema = z
  .object({
    /** Hash of primary email + primary phone */
    primary_key: z.union([DedupeKeySchema, z.literal('')]),

    /** Hash of each email address */
    email_keys: z.array(DedupeKeySchema),

    /** Hash of each phone number */
    phone_keys: z.array(DedupeKeySchema),

    /** Hash of the canonical LinkedIn URL ('' when no profile URL) */
    linkedin_url_key: z.union([DedupeKeySchema, z.literal('')]),

    /** ISO8601 timestamp of key generation */
    generated_at: z.string().datetime(),
  })
  .strict();

/**
 * Schema for dedupe match type
 */
export const DedupeMatchTypeSchema = z.enum([
  'exact',
  'email_only',
  'phone_only',
  'none',
]);

/**
 * Schema for match result
 */
export const DedupeMatchResultSchema = z
  .object({
    /** Type of match found */
    matchType: DedupeMatchTypeSchema,

    /** IDs of matching entities */
    matchedEntityIds: z.array(z.string().uuid()),

    /** Confidence level (1.0 for exact, 0.8 for partial) */
    confidence: z.number().min(0).max(1),

    /** Which key type matched */
    matchedKeyType: z
      .enum(['linkedin_url', 'primary', 'email', 'phone'])
      .nullable(),
  })
  .strict();

/**
 * Schema for generate keys input
 */
export const GenerateKeysInputSchema = z
  .object({
    /** Primary email address (normalized) */
    primaryEmail: z.string().optional(),

    /** Primary phone number (normalized) */
    primaryPhone: z.string().optional(),

    /** All email addresses (normalized) */
    allEmails: z.array(z.string()).optional(),

    /** All phone numbers (normalized) */
    allPhones: z.array(z.string()).optional(),

    /** Raw LinkedIn URL (canonicalized + hashed into linkedin_url_key) */
    linkedinUrl: z.string().optional(),
  })
  .strict();

/**
 * Schema for find matches input
 */
export const FindMatchesInputSchema = z
  .object({
    /** Dedupe key set to search for */
    keys: DedupeKeySetSchema,

    /** Entity ID to exclude from results (self) */
    excludeEntityId: z.string().uuid().optional(),

    /** Limit results */
    limit: z.number().int().positive().optional(),
  })
  .strict();

// ============================================================================
// IPC Schemas
// ============================================================================

/**
 * IPC request/response schemas for dedupe key operations
 */
export const DedupeKeyIpcSchemas = {
  /** Check if entity has dedupe keys */
  hasKeys: {
    request: z.object({ entityId: z.string().uuid() }),
    response: z.object({ hasKeys: z.boolean() }),
  },

  /** Get migration status */
  migrationStatus: {
    request: z.object({}),
    response: z.object({
      inProgress: z.boolean(),
      processed: z.number().int().nonnegative(),
      total: z.number().int().nonnegative().nullable(),
      startedAt: z.string().datetime().nullable(),
    }),
  },
};

// ============================================================================
// Type Exports (inferred from schemas)
// ============================================================================

export type DedupeKey = z.infer<typeof DedupeKeySchema>;
export type DedupeKeySetValidated = z.infer<typeof DedupeKeySetSchema>;
export type DedupeMatchTypeValidated = z.infer<typeof DedupeMatchTypeSchema>;
export type DedupeMatchResultValidated = z.infer<
  typeof DedupeMatchResultSchema
>;
export type GenerateKeysInputValidated = z.infer<
  typeof GenerateKeysInputSchema
>;
export type FindMatchesInputValidated = z.infer<typeof FindMatchesInputSchema>;

// ============================================================================
// Validation Helpers
// ============================================================================

/**
 * Validate a DedupeKeySet object
 *
 * @param data - Data to validate
 * @returns Validation result with parsed data or error
 */
export function validateDedupeKeySet(data: unknown) {
  return DedupeKeySetSchema.safeParse(data);
}

/**
 * Validate a DedupeMatchResult object
 *
 * @param data - Data to validate
 * @returns Validation result with parsed data or error
 */
export function validateDedupeMatchResult(data: unknown) {
  return DedupeMatchResultSchema.safeParse(data);
}
