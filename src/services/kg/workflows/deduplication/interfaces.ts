// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication Strategy Interfaces and Types
 *
 * Defines the contract for entity-specific deduplication strategies
 * and common types used throughout the deduplication system.
 *
 * @module deduplication/interfaces
 */

import type { Entity } from '../../../../types/kg';

/**
 * Match type classification based on confidence and method
 */
export type MatchType = 'exact' | 'high' | 'medium' | 'llm_verified';

/**
 * Recommended action based on duplicate detection results
 */
export type RecommendedAction = 'merge' | 'review' | 'create';

/**
 * Field weights for weighted similarity scoring
 *
 * All weights should sum to 1.0 for normalized scoring
 */
export type FieldWeights = Record<string, number>;

/**
 * Normalized entity representation for comparison
 *
 * Contains normalized fields, blocking keys, and optional original entity
 */
export interface NormalizedEntity {
  /** Entity identifier */
  id: string;

  /** Entity type (Contact, Company, etc.) */
  type: string;

  /** Normalized fields ready for comparison */
  normalizedFields: Record<string, any>;

  /** Blocking keys for efficient partitioning */
  blockingKeys: string[];

  /** Optional original entity for reference */
  originalEntity?: Entity;
}

/**
 * Similarity score breakdown for a comparison
 *
 * Provides overall score and field-level scores for transparency
 */
export interface SimilarityScore {
  /** Overall similarity score (0-1) */
  overall: number;

  /** Field-level similarity scores */
  fieldScores: Record<string, number>;

  /** Optional explanation of the scoring */
  explanation?: string;
}

/**
 * A potential duplicate match
 *
 * Contains all information about a detected duplicate including
 * confidence, match type, and reasoning
 */
export interface DuplicateMatch {
  /** ID of the matching entity */
  entityId: string;

  /** Confidence score (0-1) */
  confidence: number;

  /** Type of match detected */
  matchType: MatchType;

  /** Detailed similarity score breakdown */
  similarityScore: SimilarityScore;

  /** Optional explanation/reasoning for the match */
  reasoning?: string;

  /** Fields that matched between entities */
  matchedFields?: string[];
}

/**
 * Result of duplicate detection for an entity
 *
 * Contains all detected duplicates and recommended action
 */
export interface DeduplicationResult<T> {
  /** Array of duplicate matches found */
  duplicates: Array<{
    entity: T;
    match: DuplicateMatch;
  }>;

  /** Recommended action based on results */
  recommendedAction: RecommendedAction;

  /** Processing time in milliseconds */
  processingTime: number;

  /** Optional metadata about the detection process */
  metadata?: {
    blockingKeysUsed?: string[];
    candidatesEvaluated?: number;
    llmVerificationsPerformed?: number;
    [key: string]: any;
  };
}

/**
 * Options for deduplication detection
 *
 * Controls the behavior of duplicate detection including
 * confidence thresholds, LLM verification, and blocking
 */
export interface DeduplicationOptions {
  /** Confidence thresholds for classification */
  confidenceThresholds: {
    /** High confidence threshold (auto-merge candidates) */
    high: number;
    /** Low confidence threshold (review candidates) */
    low: number;
  };

  /** Enable LLM verification for borderline cases */
  useLLMVerification?: boolean;

  /** Enable blocking optimization */
  useBlocking?: boolean;

  /** Maximum number of candidates to evaluate */
  maxCandidates?: number;

  /** Custom field weights (must sum to 1.0) */
  fieldWeights?: FieldWeights;
}

/**
 * Deduplication strategy interface
 *
 * Defines the contract that entity-specific strategies must implement
 * for normalization, similarity calculation, and blocking
 *
 * @template T - The entity type this strategy handles
 */
export interface DeduplicationStrategy<T> {
  /** The entity type this strategy handles */
  entityType: string;

  /**
   * Normalize an entity for comparison
   *
   * Converts entity data to a standardized format with normalized
   * fields and blocking keys for efficient comparison
   *
   * @param entity - Raw entity to normalize
   * @returns Normalized entity representation
   */
  normalizeEntity(entity: T): NormalizedEntity;

  /**
   * Calculate similarity between two entities
   *
   * Computes field-level and overall similarity scores
   * using entity-specific logic. This is a thin wrapper that normalizes
   * both raw entities and delegates to `calculateSimilarityFromNormalized`.
   *
   * @param entity1 - First entity
   * @param entity2 - Second entity
   * @returns Similarity score breakdown
   */
  calculateSimilarity(entity1: T, entity2: T): SimilarityScore;

  /**
   * Calculate similarity between two entities that have ALREADY been
   * normalized (e.g. by the Preprocessing pipeline stage).
   *
   * This holds the actual scoring logic, decoupled from normalization.
   * Comparison-stage callers that already hold normalized entities MUST
   * call this directly instead of `calculateSimilarity` — re-normalizing
   * per pair (including regenerating hash-based dedupe keys, which involve
   * SHA-256 hashing) is redundant work the Preprocessing stage already did
   * once for every entity in the scan.
   *
   * @param normalized1 - First already-normalized entity
   * @param normalized2 - Second already-normalized entity
   * @returns Similarity score breakdown
   */
  calculateSimilarityFromNormalized(
    normalized1: NormalizedEntity,
    normalized2: NormalizedEntity
  ): SimilarityScore;

  /**
   * Get field weights for this entity type
   *
   * Returns the importance weights for different fields
   * used in weighted similarity scoring
   *
   * @returns Field weights (must sum to 1.0)
   */
  getFieldWeights(): FieldWeights;

  /**
   * Generate blocking keys for an entity
   *
   * Creates keys used to partition entities into blocks
   * for efficient O(n×k) comparison instead of O(n²)
   *
   * @param entity - Entity to generate keys for
   * @returns Array of blocking keys
   */
  getBlockingKeys(entity: T): string[];
}

/**
 * Validation result type
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate confidence thresholds
 *
 * @param thresholds - Confidence thresholds to validate
 * @returns Array of validation errors
 */
function validateConfidenceThresholds(thresholds: {
  high: number;
  low: number;
}): string[] {
  const errors: string[] = [];
  const { high, low } = thresholds;

  if (high < 0 || high > 1) {
    errors.push('High threshold must be between 0 and 1');
  }

  if (low < 0 || low > 1) {
    errors.push('Low threshold must be between 0 and 1');
  }

  if (high <= low) {
    errors.push('High threshold must be greater than low threshold');
  }

  return errors;
}

/**
 * Validate field weights
 *
 * @param fieldWeights - Field weights to validate
 * @returns Array of validation errors
 */
function validateFieldWeights(fieldWeights: FieldWeights): string[] {
  const errors: string[] = [];

  const sum = Object.values(fieldWeights).reduce(
    (total, weight) => total + weight,
    0
  );

  // Allow small floating point error (0.01 tolerance)
  if (Math.abs(sum - 1.0) > 0.01) {
    errors.push('Field weights must sum to 1.0');
  }

  // Check individual weights are in valid range
  for (const [field, weight] of Object.entries(fieldWeights)) {
    if (weight < 0 || weight > 1) {
      errors.push(`Field weight for "${field}" must be between 0 and 1`);
    }
  }

  return errors;
}

/**
 * Validate deduplication options
 *
 * Checks that confidence thresholds are properly ordered and in range,
 * and that field weights sum to 1.0 if provided
 *
 * @param options - Deduplication options to validate
 * @returns Validation result with errors if invalid
 */
export function validateDeduplicationOptions(
  options: DeduplicationOptions
): ValidationResult {
  const errors: string[] = [
    ...validateConfidenceThresholds(options.confidenceThresholds),
  ];

  if (options.fieldWeights) {
    errors.push(...validateFieldWeights(options.fieldWeights));
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validate similarity score
 *
 * Checks that overall score and all field scores are in valid range (0-1)
 *
 * @param score - Similarity score to validate
 * @returns Validation result with errors if invalid
 */
export function validateSimilarityScore(
  score: SimilarityScore
): ValidationResult {
  const errors: string[] = [];

  // Validate overall score
  if (score.overall < 0 || score.overall > 1) {
    errors.push('Overall score must be between 0 and 1');
  }

  // Validate field scores
  for (const [field, fieldScore] of Object.entries(score.fieldScores)) {
    if (fieldScore < 0 || fieldScore > 1) {
      errors.push(`Field score for "${field}" must be between 0 and 1`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Check if a string is a valid MatchType
 *
 * Type guard for MatchType validation
 *
 * @param value - Value to check
 * @returns True if value is a valid MatchType
 */
export function isValidMatchType(value: string): value is MatchType {
  return ['exact', 'high', 'medium', 'llm_verified'].includes(value);
}

// ============================================================================
// Hash-Based Deduplication Types (Golden Record Feature)
// ============================================================================

/**
 * Collection of hash-based deduplication keys for a contact
 *
 * Stored in entities.properties.dedupe_keys for O(1) exact-match detection.
 * Uses SHA-256 truncated to 16 hex characters.
 *
 * @see FR-001 through FR-012 in spec.md
 */
export interface DedupeKeySet {
  /**
   * Primary composite key: hash of primary email + primary phone
   * Format: SHA-256 truncated to 16 hex characters
   * Used for exact-match detection
   */
  primary_key: string;

  /**
   * Individual email hashes for partial matching
   * One hash per email address the contact has
   */
  email_keys: string[];

  /**
   * Individual phone hashes for partial matching
   * One hash per phone number the contact has
   */
  phone_keys: string[];

  /**
   * SHA-256 (16 hex) of the Story 50.1 canonical LinkedIn URL
   * (`linkedin.com/in/<slug>`). Empty string when the contact has no valid
   * profile URL. The strongest single identity key — two people almost never
   * share a LinkedIn profile URL.
   */
  linkedin_url_key: string;

  /**
   * Timestamp when keys were last generated
   * Used for cache invalidation and debugging
   */
  generated_at: string; // ISO8601
}

/**
 * Type of dedupe key match found
 */
export type DedupeMatchType = 'exact' | 'email_only' | 'phone_only' | 'none';

/**
 * Result of a dedupe key lookup
 */
export interface DedupeMatchResult {
  /**
   * Type of match found
   */
  matchType: DedupeMatchType;

  /**
   * IDs of matching entities
   */
  matchedEntityIds: string[];

  /**
   * Confidence level (1.0 for exact match, 0.8 for partial)
   */
  confidence: number;

  /**
   * Which key type matched
   */
  matchedKeyType: 'linkedin_url' | 'primary' | 'email' | 'phone' | null;
}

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

  /** Raw LinkedIn URL (canonicalized + hashed into linkedin_url_key) */
  linkedinUrl?: string;
}

/**
 * Input for finding matches by dedupe keys
 */
export interface FindMatchesInput {
  /** Dedupe key set to search for */
  keys: DedupeKeySet;

  /** Entity ID to exclude from results (self) */
  excludeEntityId?: string;

  /** Limit results */
  limit?: number;
}

/**
 * Extended NormalizedEntity with optional dedupe keys
 */
export interface NormalizedEntityWithDedupeKeys extends NormalizedEntity {
  /**
   * Hash-based deduplication keys (optional for backward compatibility)
   * Generated during preprocessing if emails/phones present
   */
  dedupeKeys?: DedupeKeySet;
}
