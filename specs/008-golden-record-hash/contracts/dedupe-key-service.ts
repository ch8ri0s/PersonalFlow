/**
 * DedupeKeyService API Contract
 *
 * Defines the interface for hash-based deduplication key operations.
 * This service integrates with the existing deduplication pipeline.
 *
 * @module contracts/dedupe-key-service
 */

import { z } from 'zod';
import type { ServiceResult } from '../../../../src/types/services';
import type { Entity } from '../../../../src/types/kg';

// ============================================================================
// Schemas
// ============================================================================

/**
 * Schema for a single dedupe key (16-char hex)
 */
export const DedupeKeySchema = z.string().length(16).regex(/^[a-f0-9]+$/, {
  message: 'Dedupe key must be 16 lowercase hex characters',
});

/**
 * Schema for the complete dedupe key set
 */
export const DedupeKeySetSchema = z.object({
  /** Hash of primary email + primary phone */
  primary_key: DedupeKeySchema,

  /** Hash of each email address */
  email_keys: z.array(DedupeKeySchema),

  /** Hash of each phone number */
  phone_keys: z.array(DedupeKeySchema),

  /** ISO8601 timestamp of key generation */
  generated_at: z.string().datetime(),
});

/**
 * Schema for match result
 */
export const DedupeMatchResultSchema = z.object({
  /** Type of match found */
  matchType: z.enum(['exact', 'email_only', 'phone_only', 'none']),

  /** IDs of matching entities */
  matchedEntityIds: z.array(z.string().uuid()),

  /** Confidence level (1.0 for exact, 0.8 for partial) */
  confidence: z.number().min(0).max(1),

  /** Which key type matched */
  matchedKeyType: z.enum(['primary', 'email', 'phone']).nullable(),
});

// ============================================================================
// Types
// ============================================================================

export type DedupeKey = z.infer<typeof DedupeKeySchema>;
export type DedupeKeySet = z.infer<typeof DedupeKeySetSchema>;
export type DedupeMatchResult = z.infer<typeof DedupeMatchResultSchema>;

/**
 * Input for generating dedupe keys
 */
export interface GenerateKeysInput {
  /** Primary email address (normalized) */
  primaryEmail?: string;

  /** Primary phone number (normalized) */
  primaryPhone?: string;

  /** All email addresses (normalized) */
  allEmails?: string[];

  /** All phone numbers (normalized) */
  allPhones?: string[];
}

/**
 * Input for finding matches
 */
export interface FindMatchesInput {
  /** Dedupe key set to search for */
  keys: DedupeKeySet;

  /** Entity ID to exclude from results (self) */
  excludeEntityId?: string;

  /** Limit results */
  limit?: number;
}

// ============================================================================
// Service Interface
// ============================================================================

/**
 * DedupeKeyService interface
 *
 * Provides hash-based deduplication key generation and lookup.
 */
export interface IDedupeKeyService {
  /**
   * Generate dedupe keys from normalized email/phone values
   *
   * @param input - Email and phone values to hash
   * @returns ServiceResult with generated DedupeKeySet
   *
   * @example
   * const result = service.generateKeys({
   *   primaryEmail: 'john@example.com',
   *   primaryPhone: '+15551234567',
   *   allEmails: ['john@example.com', 'j.doe@work.com'],
   *   allPhones: ['+15551234567'],
   * });
   */
  generateKeys(input: GenerateKeysInput): ServiceResult<DedupeKeySet>;

  /**
   * Find entities matching the given dedupe keys
   *
   * @param input - Keys to search for and options
   * @returns ServiceResult with match result
   *
   * @example
   * const result = await service.findMatches({
   *   keys: dedupeKeySet,
   *   excludeEntityId: 'current-entity-id',
   * });
   */
  findMatches(input: FindMatchesInput): Promise<ServiceResult<DedupeMatchResult>>;

  /**
   * Generate and save dedupe keys for an entity
   *
   * Uses row-level locking to prevent concurrent updates.
   *
   * @param entityId - Entity to update
   * @returns ServiceResult with updated DedupeKeySet
   */
  generateAndSaveKeys(entityId: string): Promise<ServiceResult<DedupeKeySet>>;

  /**
   * Regenerate keys for an entity (called when email/phone changes)
   *
   * @param entityId - Entity to regenerate keys for
   * @returns ServiceResult with new DedupeKeySet
   */
  regenerateKeys(entityId: string): Promise<ServiceResult<DedupeKeySet>>;

  /**
   * Check if an entity has dedupe keys
   *
   * @param entityId - Entity to check
   * @returns ServiceResult with boolean
   */
  hasKeys(entityId: string): Promise<ServiceResult<boolean>>;

  /**
   * Migrate existing contacts to have dedupe keys
   *
   * Processes contacts in batches, emitting progress events.
   *
   * @param batchSize - Number of contacts per batch (default: 100)
   * @returns ServiceResult with migration stats
   */
  migrateExistingContacts(batchSize?: number): Promise<
    ServiceResult<{
      processed: number;
      failed: number;
      skipped: number;
    }>
  >;
}

// ============================================================================
// IPC Channel Definitions (if exposed to renderer)
// ============================================================================

/**
 * IPC channels for dedupe key operations
 *
 * Note: Most operations are internal to the main process.
 * Only expose to renderer if UI needs to display key status.
 */
export const DEDUPE_KEY_CHANNELS = {
  /** Check if contact has dedupe keys */
  HAS_KEYS: 'dedupe-key:has-keys',

  /** Get migration status */
  MIGRATION_STATUS: 'dedupe-key:migration-status',
} as const;

/**
 * IPC request/response schemas
 */
export const DedupeKeyIpcSchemas = {
  hasKeys: {
    request: z.object({ entityId: z.string().uuid() }),
    response: z.object({ hasKeys: z.boolean() }),
  },
  migrationStatus: {
    request: z.object({}),
    response: z.object({
      inProgress: z.boolean(),
      processed: z.number(),
      total: z.number().nullable(),
      startedAt: z.string().datetime().nullable(),
    }),
  },
};
