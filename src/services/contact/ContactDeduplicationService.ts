import { Contact } from '../../types';
import {
  UnifiedContactFormData,
  DuplicateCheckResult,
} from '../../renderer/src/types/UnifiedContactModal';
import { ContactService } from '../ContactService';
import { logger } from '../../utils/logger';

// Import strategies
import { FuzzyMatchingStrategy } from './deduplication/strategies/FuzzyMatchingStrategy';
import { VectorEmbeddingStrategy } from './deduplication/strategies/VectorEmbeddingStrategy';

// Import configuration and interfaces
import {
  DeduplicationConfig,
  IDeduplicationStrategy,
} from './deduplication/interfaces';
import { DEFAULT_DEDUPLICATION_CONFIG } from './deduplication/constants';

/**
 * Modern ContactDeduplicationService using strategy pattern
 * Supports multiple deduplication strategies with fallback mechanisms
 */
export class ContactDeduplicationService {
  private strategies: IDeduplicationStrategy[] = [];
  private config: DeduplicationConfig = { ...DEFAULT_DEDUPLICATION_CONFIG };
  private initialized = false;

  constructor(
    private contactService?: ContactService, // eslint-disable-line no-unused-vars
    private vectorStoreService?: any, // eslint-disable-line no-unused-vars
    private contactVectorDeduplicationService?: any // eslint-disable-line no-unused-vars
  ) {
    this.setupStrategies();
  }

  /**
   * Initialize the deduplication service and all strategies
   */
  async initialize(): Promise<void> {
    try {
      // Initialize all strategies
      await this.initializeStrategies();

      this.initialized = true;
      if (logger && logger.info) {
        logger.info('ContactDeduplicationService: Initialization complete');
      }
    } catch (error) {
      if (logger && logger.error) {
        logger.error('ContactDeduplicationService: Initialization failed', {
          error,
        });
      }
      throw error;
    }
  }

  private async initializeStrategies(): Promise<void> {
    for (const strategy of this.strategies) {
      await this.initializeStrategy(strategy);
    }
  }

  private async initializeStrategy(
    strategy: IDeduplicationStrategy
  ): Promise<void> {
    try {
      await strategy.initialize();
      if (logger?.debug) {
        logger.debug(
          `ContactDeduplicationService: Initialized strategy ${strategy.getName()}`
        );
      }
    } catch (error) {
      if (logger?.warn) {
        logger.warn(
          `ContactDeduplicationService: Failed to initialize strategy ${strategy.getName()}`,
          { error }
        );
      }
    }
  }

  /**
   * Check for duplicates using the best available strategy
   */
  async checkForDuplicates(
    contactData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult> {
    if (!this.config.enabled) {
      return this.createDisabledResult();
    }

    const existingContacts = await this.getExistingContacts();
    this.logContactComparison(contactData, existingContacts);

    if (existingContacts.length === 0) {
      return this.createNoContactsResult();
    }

    // Try vector service first
    const vectorResult = await this.tryVectorService(contactData);
    if (vectorResult) return vectorResult;

    // Try fallback strategies
    const strategyResult = await this.tryStrategies(
      contactData,
      existingContacts
    );
    return strategyResult || this.createNoStrategiesResult();
  }

  private createDisabledResult(): DuplicateCheckResult {
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'Deduplication is disabled',
    };
  }

  private createNoContactsResult(): DuplicateCheckResult {
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'No existing contacts to compare against',
    };
  }

  private createNoStrategiesResult(): DuplicateCheckResult {
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'No deduplication strategies available',
    };
  }

  private logContactComparison(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[]
  ): void {
    if (logger?.info) {
      logger.info('🔍 DEDUPLICATION: Contact comparison', {
        input: {
          firstName: contactData.firstName,
          lastName: contactData.lastName,
        },
        existingCount: existingContacts.length,
      });
    }
  }

  private async tryVectorService(
    contactData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult | null> {
    if (!this.contactVectorDeduplicationService?.isReady()) {
      return null;
    }

    try {
      const result =
        await this.contactVectorDeduplicationService.checkForDuplicates(
          contactData
        );
      result.reasoning = `[VectorService] ${result.reasoning}`;
      return result;
    } catch (error) {
      if (logger?.warn) {
        logger.warn('ContactDeduplicationService: Vector service failed', {
          error,
        });
      }
      return null;
    }
  }

  private async tryStrategies(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[]
  ): Promise<DuplicateCheckResult | null> {
    const sortedStrategies = [...this.strategies].sort(
      (a, b) => b.getPriority() - a.getPriority()
    );

    for (const strategy of sortedStrategies) {
      if (strategy.isAvailable()) {
        const result = await this.tryStrategy(
          strategy,
          contactData,
          existingContacts
        );
        if (result) return result;
      }
    }
    return null;
  }

  private async tryStrategy(
    strategy: IDeduplicationStrategy,
    contactData: UnifiedContactFormData,
    existingContacts: Contact[]
  ): Promise<DuplicateCheckResult | null> {
    try {
      const result = await strategy.checkForDuplicates(
        contactData,
        existingContacts,
        this.config
      );
      result.reasoning = `[${strategy.getName()}] ${result.reasoning}`;
      return result;
    } catch (error) {
      if (logger?.warn) {
        logger.warn(
          `ContactDeduplicationService: Strategy ${strategy.getName()} failed`,
          { error }
        );
      }
      return null;
    }
  }

  /**
   * Update configuration
   */
  async updateConfig(config: Partial<DeduplicationConfig>): Promise<void> {
    this.config = { ...this.config, ...config };

    // Extract threshold from prompt if not explicitly provided
    if (config.confidenceThreshold === undefined) {
      await this.extractThresholdFromPrompt();
    }

    if (logger?.debug) {
      logger.debug('Deduplication config updated', { config: this.config });
    }
  }

  private async extractThresholdFromPrompt(): Promise<void> {
    // Note: promptManager is not available in current constructor, skipping for now
    // This method can be enhanced when promptManager is properly injected
  }

  /**
   * Get current configuration
   */
  getConfig(): DeduplicationConfig {
    return { ...this.config };
  }

  /**
   * Test specific strategy (for debugging)
   */
  async testWithStrategy(
    strategyName: string,
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): Promise<DuplicateCheckResult> {
    const strategy = this.strategies.find((s) => s.getName() === strategyName);
    if (!strategy) {
      throw new Error(`Strategy ${strategyName} not found`);
    }

    if (!strategy.isAvailable()) {
      throw new Error(`Strategy ${strategyName} not available`);
    }

    return strategy.checkForDuplicates(
      newContact,
      [existingContact],
      this.config
    );
  }

  /**
   * Get available strategies for debugging
   */
  getAvailableStrategies(): Array<{
    name: string;
    priority: number;
    available: boolean;
  }> {
    return this.strategies.map((strategy) => ({
      name: strategy.getName(),
      priority: strategy.getPriority(),
      available: strategy.isAvailable(),
    }));
  }

  /**
   * Get existing contacts for comparison
   */
  private async getExistingContacts(): Promise<Contact[]> {
    if (!this.contactService) {
      return [];
    }

    try {
      const contactsResult = await this.contactService.getAll();

      if (!contactsResult.success || !contactsResult.data) {
        if (logger?.warn) {
          logger.warn('Failed to retrieve contacts', {
            error: contactsResult.error,
          });
        }
        return [];
      }

      const contacts = contactsResult.data;
      return contacts.slice(0, this.config.maxExistingContacts);
    } catch (error) {
      if (logger?.error) {
        logger.error('Failed to get existing contacts', { error });
      }
      return [];
    }
  }

  // Legacy compatibility methods (can be removed once all references are updated)

  /**
   * @deprecated Use checkForDuplicates instead
   */
  async findPotentialDuplicates(
    contactData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult> {
    if (logger && logger.warn) {
      logger.warn(
        'ContactDeduplicationService: Using deprecated findPotentialDuplicates method'
      );
    }
    return this.checkForDuplicates(contactData);
  }

  /**
   * Test deduplication with specific contacts (for debugging)
   */
  async testDeduplication(
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): Promise<DuplicateCheckResult> {
    return this.testWithStrategy('FuzzyMatching', newContact, existingContact);
  }

  /**
   * Update the deduplication prompt
   */
  async updatePrompt(): Promise<void> {
    // Note: Prompt management not available in current architecture
    // This method can be enhanced when prompt management is properly implemented
  }

  /**
   * Clear deduplication cache (placeholder - no cache implemented yet)
   */
  clearCache(): void {
    // No-op for now since we don't have caching implemented
    if (logger && logger.debug) {
      logger.debug(
        'ContactDeduplicationService: Cache clear requested (no cache implemented)'
      );
    }
  }

  /**
   * Get cache statistics (placeholder - no cache implemented yet)
   */
  getCacheStats(): any {
    return {
      enabled: false,
      size: 0,
      hits: 0,
      misses: 0,
      message: 'Caching not implemented yet',
    };
  }

  private setupStrategies(): void {
    // Setup deduplication strategies in priority order
    if (this.contactVectorDeduplicationService) {
      this.strategies.push(this.contactVectorDeduplicationService);
    }

    // Vector embedding strategy (if vector store service is available)
    if (this.vectorStoreService) {
      const vectorStrategy = new VectorEmbeddingStrategy(
        this.vectorStoreService
      );
      this.strategies.push(vectorStrategy);
    }

    // Add fuzzy matching as fallback
    this.strategies.push(new FuzzyMatchingStrategy());
  }
}
