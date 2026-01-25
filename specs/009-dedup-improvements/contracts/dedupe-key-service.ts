/**
 * DedupeKeyService Contract
 *
 * Type definitions for the service responsible for managing dedupe keys
 * on entity properties in the Knowledge Graph.
 *
 * @module contracts/dedupe-key-service
 */

import type { ServiceResult } from '../../../src/types/services';
import type { Entity } from '../../../src/types/kg';

/**
 * Literal type for array key types - enforces SQL safety via TypeScript.
 * CRITICAL: This type narrowing prevents SQL injection by restricting
 * valid column/property names at compile time.
 */
export type DedupeKeyType = 'email_keys' | 'phone_keys';

/**
 * Contact dedupe properties stored in entity.properties JSON.
 */
export interface ContactDedupeProperties {
  /** SHA-256 hash (16 chars) of primary identifier */
  primary_key?: string;
  /** Array of SHA-256 hashes for each email */
  email_keys?: string[];
  /** Array of SHA-256 hashes for each phone */
  phone_keys?: string[];
}

/**
 * Input for generating dedupe keys.
 */
export interface DedupeKeyInput {
  firstName: string;
  lastName: string;
  emails?: string[];
  phones?: string[];
}

/**
 * Result of key generation including all computed keys.
 */
export interface DedupeKeyGenerationResult {
  primaryKey: string;
  emailKeys: string[];
  phoneKeys: string[];
}

/**
 * Options for key generation.
 */
export interface GenerateKeysOptions {
  /** Skip regenerating if keys already exist (default: false) */
  skipExisting?: boolean;
  /** Use IMMEDIATE transaction for atomic update (default: true) */
  useTransaction?: boolean;
}

/**
 * DedupeKeyService interface for managing entity dedupe keys.
 */
export interface IDedupeKeyService {
  /**
   * Generate and save dedupe keys to an entity.
   *
   * Uses IMMEDIATE transaction for row-level locking (FR-009).
   * Uses json_set() for atomic property updates (FR-008).
   *
   * @param entityId - Entity ID to update
   * @param input - Contact data for key generation
   * @param options - Generation options
   * @returns ServiceResult with generated keys
   */
  generateAndSaveKeys(
    entityId: string,
    input: DedupeKeyInput,
    options?: GenerateKeysOptions
  ): Promise<ServiceResult<DedupeKeyGenerationResult>>;

  /**
   * Query entities by array key (email_keys or phone_keys).
   *
   * Type-safe: keyType parameter restricted to literal types (FR-007).
   *
   * @param keyType - 'email_keys' or 'phone_keys' (type-narrowed)
   * @param hashValue - Hash key to search for
   * @returns ServiceResult with matching entities
   */
  queryByArrayKey(
    keyType: DedupeKeyType,
    hashValue: string
  ): Promise<ServiceResult<Entity[]>>;

  /**
   * Query entity by primary key.
   *
   * Uses indexed lookup for O(1) performance.
   *
   * @param primaryKey - Primary dedupe key hash
   * @returns ServiceResult with matching entity or null
   */
  queryByPrimaryKey(
    primaryKey: string
  ): Promise<ServiceResult<Entity | null>>;

  /**
   * Save keys to entity properties atomically.
   *
   * Uses json_set() for atomic update (FR-008).
   *
   * @param entityId - Entity ID to update
   * @param keys - Keys to save
   * @returns ServiceResult indicating success/failure
   */
  saveKeysToEntity(
    entityId: string,
    keys: ContactDedupeProperties
  ): Promise<ServiceResult<void>>;

  /**
   * Validate all dedupe keys on an entity.
   *
   * @param entityId - Entity ID to validate
   * @returns ServiceResult with validation status
   */
  validateEntityKeys(
    entityId: string
  ): Promise<ServiceResult<{ valid: boolean; issues: string[] }>>;
}
