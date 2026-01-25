/**
 * SearchService Extensions Contract
 *
 * Type definitions for hash-key-optimized search methods added to SearchService.
 *
 * @module contracts/search-service-extensions
 */

import type { ServiceResult } from '../../../src/types/services';
import type { Entity } from '../../../src/types/kg';

/**
 * Search result with performance metadata.
 */
export interface HashKeySearchResult {
  /** Matching entities */
  entities: Entity[];
  /** Whether hash key index was used */
  usedHashIndex: boolean;
  /** Query execution time in ms */
  executionTimeMs: number;
}

/**
 * Options for hash-key-optimized search.
 */
export interface HashKeySearchOptions {
  /** Prefer hash lookup over property search (default: true) */
  preferHashLookup?: boolean;
  /** Include performance metrics in result (default: false) */
  includeMetrics?: boolean;
  /** Maximum results to return (default: 10) */
  limit?: number;
}

/**
 * Extended SearchService methods for hash-key-optimized lookups.
 *
 * These methods are added to the existing SearchService facade
 * and leverage dedupe hash keys for O(1) lookups where available.
 */
export interface ISearchServiceHashExtensions {
  /**
   * Find contacts by email address using hash key optimization.
   *
   * Implementation:
   * 1. Normalize email
   * 2. Generate hash key
   * 3. Query by email_keys array
   * 4. Fall back to property search if no hash keys exist
   *
   * @param email - Email address to search
   * @param options - Search options
   * @returns ServiceResult with matching contacts
   */
  findByEmailOptimized(
    email: string,
    options?: HashKeySearchOptions
  ): Promise<ServiceResult<HashKeySearchResult>>;

  /**
   * Find contacts by phone number using hash key optimization.
   *
   * Implementation:
   * 1. Normalize phone (digits only)
   * 2. Generate hash key
   * 3. Query by phone_keys array
   * 4. Fall back to property search if no hash keys exist
   *
   * @param phone - Phone number to search
   * @param options - Search options
   * @returns ServiceResult with matching contacts
   */
  findByPhoneOptimized(
    phone: string,
    options?: HashKeySearchOptions
  ): Promise<ServiceResult<HashKeySearchResult>>;

  /**
   * Find contact by primary dedupe key.
   *
   * Uses indexed lookup for O(1) performance.
   *
   * @param primaryKey - Primary dedupe key hash (16-char hex)
   * @returns ServiceResult with matching contact or null
   */
  findByPrimaryKey(
    primaryKey: string
  ): Promise<ServiceResult<Entity | null>>;
}
