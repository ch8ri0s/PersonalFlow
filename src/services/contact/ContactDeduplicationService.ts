import { Contact } from '../../types';
import { UnifiedContactFormData, DuplicateCheckResult } from '../../renderer/src/types/UnifiedContactModal';
import { ContactService } from '../ContactService';
import { logger } from '../../utils/logger';

// Import strategies
import { FuzzyMatchingStrategy } from './deduplication/strategies/FuzzyMatchingStrategy';

// Import configuration and interfaces
import { 
  DeduplicationConfig, 
  IDeduplicationStrategy 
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
    private promptManager?: any,
    private aiService?: any,
    private contactService?: ContactService,
    private monitoringService?: any,
    private vectorStoreService?: any,
    private embeddingsService?: any,
    private contactVectorDeduplicationService?: any
  ) {
    this.initializeStrategies();
  }

  /**
   * Initialize the deduplication service and all strategies
   */
  async initialize(): Promise<void> {
    try {
      console.log('Initializing ContactDeduplicationService');
      
      // Initialize all strategies
      for (const strategy of this.strategies) {
        try {
          await strategy.initialize();
          if (logger && logger.debug) {
            logger.debug(`ContactDeduplicationService: Initialized strategy ${strategy.getName()}`);
          }
        } catch (error) {
          if (logger && logger.warn) {
            logger.warn(`ContactDeduplicationService: Failed to initialize strategy ${strategy.getName()}`, { error });
          }
        }
      }

      this.initialized = true;
      if (logger && logger.info) {
        logger.info('ContactDeduplicationService: Initialization complete');
      }
    } catch (error) {
      if (logger && logger.error) {
        logger.error('ContactDeduplicationService: Initialization failed', { error });
      }
      throw error;
    }
  }

  /**
   * Check for duplicates using the best available strategy
   */
  async checkForDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult> {
    if (!this.config.enabled) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Deduplication is disabled'
      };
    }

    // Get existing contacts
    const existingContacts = await this.getExistingContacts();
    
    if (logger && logger.info) {
      logger.info('🔍 DEDUPLICATION: Getting existing contacts for comparison', {
        inputContact: {
          firstName: contactData.firstName,
          lastName: contactData.lastName
        }
      });
    }

    if (logger && logger.info) {
      logger.info('🔍 DEDUPLICATION: Found existing contacts', {
        count: existingContacts.length,
        contacts: existingContacts.slice(0, 3).map(c => ({
          id: c.id,
          name: `${c.first_name} ${c.last_name}`
        }))
      });
    }

    if (existingContacts.length === 0) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'No existing contacts to compare against'
      };
    }

    // Try ContactVectorDeduplicationService first (highest priority)
    if (this.contactVectorDeduplicationService && this.contactVectorDeduplicationService.isReady()) {
      try {
        if (logger && logger.debug) {
          logger.debug('ContactDeduplicationService: Using ContactVectorDeduplicationService');
        }
        const result = await this.contactVectorDeduplicationService.checkForDuplicates(contactData);
        
        // Add service name to reasoning for debugging
        result.reasoning = `[VectorService] ${result.reasoning}`;
        
        return result;
      } catch (error) {
        if (logger && logger.warn) {
          logger.warn('ContactDeduplicationService: ContactVectorDeduplicationService failed', { error });
        }
      }
    } else {
      if (logger && logger.debug) {
        logger.debug('ContactDeduplicationService: ContactVectorDeduplicationService not available or ready');
      }
    }

    // Try strategies in order of priority (highest first)
    const sortedStrategies = [...this.strategies].sort((a, b) => b.getPriority() - a.getPriority());
    
    for (const strategy of sortedStrategies) {
      if (strategy.isAvailable()) {
        try {
          if (logger && logger.debug) {
            logger.debug(`ContactDeduplicationService: Trying strategy ${strategy.getName()}`);
          }
          const result = await strategy.checkForDuplicates(contactData, existingContacts, this.config);
          
          // Add strategy name to reasoning for debugging
          result.reasoning = `[${strategy.getName()}] ${result.reasoning}`;
          
          return result;
        } catch (error) {
          if (logger && logger.warn) {
            logger.warn(`ContactDeduplicationService: Strategy ${strategy.getName()} failed`, { error });
          }
          // Continue to next strategy
        }
      } else {
        if (logger && logger.debug) {
          logger.debug(`ContactDeduplicationService: Strategy ${strategy.getName()} not available`);
        }
      }
    }

    // No strategies worked
    return {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'No deduplication strategies available'
    };
  }

  /**
   * Update configuration
   */
  async updateConfig(config: Partial<DeduplicationConfig>): Promise<void> {
    this.config = { ...this.config, ...config };
    
    // Extract confidence threshold from prompt if available
    if (this.promptManager && config.confidenceThreshold === undefined) {
      try {
        const prompt = await this.promptManager.getPrompt('contact-deduplication');
        const thresholdMatch = prompt.match(/CONFIDENCE_THRESHOLD\s*[:=]\s*(\d{1,3})/i);
        if (thresholdMatch) {
          this.config.confidenceThreshold = parseInt(thresholdMatch[1], 10);
          if (logger && logger.info) {
            logger.info('🔍 DEDUPLICATION: Threshold overridden from prompt', { 
              threshold: this.config.confidenceThreshold 
            });
          }
        }
      } catch (error) {
        if (logger && logger.warn) {
          logger.warn('ContactDeduplicationService: Failed to get prompt threshold', { error });
        }
      }
    }

    if (logger && logger.debug) {
      logger.debug('Deduplication config updated', { config: this.config });
    }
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
    const strategy = this.strategies.find(s => s.getName() === strategyName);
    if (!strategy) {
      throw new Error(`Strategy ${strategyName} not found`);
    }

    if (!strategy.isAvailable()) {
      throw new Error(`Strategy ${strategyName} not available`);
    }

    return strategy.checkForDuplicates(newContact, [existingContact], this.config);
  }

  /**
   * Get available strategies for debugging
   */
  getAvailableStrategies(): Array<{ name: string; priority: number; available: boolean }> {
    return this.strategies.map(strategy => ({
      name: strategy.getName(),
      priority: strategy.getPriority(),
      available: strategy.isAvailable()
    }));
  }

  /**
   * Initialize all available strategies
   */
  private initializeStrategies(): void {
    // Fuzzy matching strategy (fallback)
    const fuzzyStrategy = new FuzzyMatchingStrategy();
    this.strategies.push(fuzzyStrategy);

    if (logger && logger.debug) {
      logger.debug('ContactDeduplicationService: Initialized strategies', {
        strategies: this.strategies.map(s => ({ name: s.getName(), priority: s.getPriority() }))
      });
    }
  }

  /**
   * Get existing contacts for comparison
   */
  private async getExistingContacts(): Promise<Contact[]> {
    try {
      if (!this.contactService) {
        if (logger && logger.warn) {
          logger.warn('ContactDeduplicationService: No contact service available');
        }
        return [];
      }

      const contactsResult = await this.contactService.getAll();
      
      if (!contactsResult.success || !contactsResult.data) {
        if (logger && logger.warn) {
          logger.warn('ContactDeduplicationService: Failed to retrieve contacts', {
            error: contactsResult.error
          });
        }
        return [];
      }

      const contacts = contactsResult.data;
      
      // Limit contacts to prevent performance issues
      const limitedContacts = contacts.slice(0, this.config.maxExistingContacts);
      
      if (logger && logger.debug) {
        logger.debug('ContactDeduplicationService: Retrieved existing contacts', {
          total: contacts.length,
          limited: limitedContacts.length
        });
      }

      return limitedContacts;
    } catch (error) {
      if (logger && logger.error) {
        logger.error('ContactDeduplicationService: Failed to get existing contacts', { error });
      }
      return [];
    }
  }

  // Legacy compatibility methods (can be removed once all references are updated)
  
  /**
   * @deprecated Use checkForDuplicates instead
   */
  async findPotentialDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult> {
    if (logger && logger.warn) {
      logger.warn('ContactDeduplicationService: Using deprecated findPotentialDuplicates method');
    }
    return this.checkForDuplicates(contactData);
  }

  /**
   * Test deduplication with specific contacts (for debugging)
   */
  async testDeduplication(newContact: UnifiedContactFormData, existingContact: Contact): Promise<DuplicateCheckResult> {
    return this.testWithStrategy('FuzzyMatching', newContact, existingContact);
  }

  /**
   * Update the deduplication prompt
   */
  async updatePrompt(prompt: string): Promise<void> {
    if (this.promptManager && this.promptManager.updatePrompt) {
      await this.promptManager.updatePrompt('contact-deduplication', prompt);
    }
  }

  /**
   * Clear deduplication cache (placeholder - no cache implemented yet)
   */
  clearCache(): void {
    // No-op for now since we don't have caching implemented
    if (logger && logger.debug) {
      logger.debug('ContactDeduplicationService: Cache clear requested (no cache implemented)');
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
      message: 'Caching not implemented yet'
    };
  }
}