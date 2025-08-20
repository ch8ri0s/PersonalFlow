import { Contact } from '../../../types';
import { UnifiedContactFormData, DuplicateCheckResult } from '../../../renderer/src/types/UnifiedContactModal';
import { ServiceResult } from '../../../types/services';

/**
 * Configuration for deduplication services
 */
export interface DeduplicationConfig {
  enabled: boolean;
  confidenceThreshold: number;
  checkFields: string[];
  maxExistingContacts: number;
  cacheDurationMinutes: number;
}

/**
 * Base interface for all deduplication strategies
 */
export interface IDeduplicationStrategy {
  /**
   * Initialize the strategy
   */
  initialize(): Promise<void>;

  /**
   * Check if the strategy is available/initialized
   */
  isAvailable(): boolean;

  /**
   * Perform duplicate detection
   */
  checkForDuplicates(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[],
    config: DeduplicationConfig
  ): Promise<DuplicateCheckResult>;

  /**
   * Get strategy priority (higher = preferred)
   */
  getPriority(): number;

  /**
   * Get strategy name for logging
   */
  getName(): string;
}

/**
 * Interface for vector-based deduplication
 */
export interface IVectorDeduplicationStrategy extends IDeduplicationStrategy {
  /**
   * Generate embeddings for contact data
   */
  generateEmbedding(contactData: UnifiedContactFormData): Promise<number[]>;

  /**
   * Find similar contacts using vector similarity
   */
  findSimilarContacts(
    embedding: number[],
    maxResults: number
  ): Promise<Array<{ contactId: string; similarity: number }>>;
}

/**
 * Interface for LLM-based deduplication
 */
export interface ILLMDeduplicationStrategy extends IDeduplicationStrategy {
  /**
   * Analyze contacts using LLM
   */
  analyzeWithLLM(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[],
    prompt: string
  ): Promise<DuplicateCheckResult>;
}

/**
 * Interface for fuzzy matching deduplication
 */
export interface IFuzzyMatchingStrategy extends IDeduplicationStrategy {
  /**
   * Calculate string similarity between two strings
   */
  calculateSimilarity(str1: string, str2: string): number;

  /**
   * Find fuzzy matches for contact
   */
  findFuzzyMatches(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[],
    threshold: number
  ): Promise<DuplicateCheckResult>;
}

/**
 * Interface for deduplication cache
 */
export interface IDeduplicationCache {
  /**
   * Get cached result
   */
  get(key: string): DuplicateCheckResult | null;

  /**
   * Set cached result
   */
  set(key: string, result: DuplicateCheckResult, ttlMinutes?: number): void;

  /**
   * Clear cache
   */
  clear(): void;

  /**
   * Generate cache key for contact data
   */
  generateKey(contactData: UnifiedContactFormData): string;

  /**
   * Get cache statistics
   */
  getStats(): { size: number; oldestEntry: number | null };
}

/**
 * Interface for contact filtering and sampling
 */
export interface IContactFilter {
  /**
   * Get relevant contacts for deduplication analysis
   */
  getRelevantContacts(
    contactData: UnifiedContactFormData,
    allContacts: Contact[],
    maxContacts: number
  ): Promise<Contact[]>;

  /**
   * Filter contacts by criteria
   */
  filterByCriteria(
    contacts: Contact[],
    criteria: {
      nameMatch?: boolean;
      emailDomainMatch?: boolean;
      companyMatch?: boolean;
    }
  ): Contact[];
}

/**
 * Main deduplication coordinator interface
 */
export interface IDeduplicationCoordinator {
  /**
   * Register a deduplication strategy
   */
  registerStrategy(strategy: IDeduplicationStrategy): void;

  /**
   * Check for duplicates using the best available strategy
   */
  checkForDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult>;

  /**
   * Update configuration
   */
  updateConfig(config: Partial<DeduplicationConfig>): Promise<void>;

  /**
   * Get current configuration
   */
  getConfig(): DeduplicationConfig;

  /**
   * Test deduplication with specific strategy
   */
  testWithStrategy(
    strategyName: string,
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): Promise<DuplicateCheckResult>;
}

/**
 * Strategy factory interface
 */
export interface IDeduplicationStrategyFactory {
  /**
   * Create vector deduplication strategy
   */
  createVectorStrategy(): Promise<IVectorDeduplicationStrategy>;

  /**
   * Create LLM deduplication strategy
   */
  createLLMStrategy(): Promise<ILLMDeduplicationStrategy>;

  /**
   * Create fuzzy matching strategy
   */
  createFuzzyStrategy(): IFuzzyMatchingStrategy;

  /**
   * Create all available strategies
   */
  createAllStrategies(): Promise<IDeduplicationStrategy[]>;
}

/**
 * Monitoring interface for deduplication operations
 */
export interface IDeduplicationMonitoring {
  /**
   * Start monitoring an operation
   */
  startOperation(type: string, metadata?: Record<string, any>): Promise<string | null>;

  /**
   * Complete an operation
   */
  completeOperation(
    operationId: string | null,
    success: boolean,
    result?: any,
    error?: string,
    metadata?: Record<string, any>
  ): Promise<void>;
}