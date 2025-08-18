import { Contact } from '../../../types';
import { UnifiedContactFormData, DuplicateCheckResult } from '../../../renderer/src/types/UnifiedContactModal';
import { 
  IDeduplicationStrategy, 
  IDeduplicationCoordinator, 
  DeduplicationConfig 
} from './interfaces';
import { DeduplicationConstants, DEFAULT_DEDUPLICATION_CONFIG } from './constants';
import { logger } from '../../../utils/logger';

/**
 * Coordinates multiple deduplication strategies and selects the best available one
 */
export class DeduplicationCoordinator implements IDeduplicationCoordinator {
  private strategies: IDeduplicationStrategy[] = [];
  private config: DeduplicationConfig = { ...DEFAULT_DEDUPLICATION_CONFIG };

  async initialize(): Promise<void> {
    // Initialize all registered strategies
    for (const strategy of this.strategies) {
      try {
        await strategy.initialize();
        logger.debug(`DeduplicationCoordinator: Initialized strategy ${strategy.getName()}`);
      } catch (error) {
        logger.warn(`DeduplicationCoordinator: Failed to initialize strategy ${strategy.getName()}`, { error });
      }
    }
  }

  registerStrategy(strategy: IDeduplicationStrategy): void {
    this.strategies.push(strategy);
    // Sort by priority (highest first)
    this.strategies.sort((a, b) => b.getPriority() - a.getPriority());
    logger.debug(`DeduplicationCoordinator: Registered strategy ${strategy.getName()} with priority ${strategy.getPriority()}`);
  }

  async checkForDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult> {
    if (!this.config.enabled) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Deduplication is disabled'
      };
    }

    // Get existing contacts (this would normally come from ContactService)
    const existingContacts: Contact[] = []; // This should be injected

    // Try strategies in order of priority
    for (const strategy of this.strategies) {
      if (strategy.isAvailable()) {
        try {
          logger.debug(`DeduplicationCoordinator: Trying strategy ${strategy.getName()}`);
          const result = await strategy.checkForDuplicates(contactData, existingContacts, this.config);
          
          // Add strategy name to reasoning
          result.reasoning = `[${strategy.getName()}] ${result.reasoning}`;
          
          return result;
        } catch (error) {
          logger.warn(`DeduplicationCoordinator: Strategy ${strategy.getName()} failed`, { error });
          // Continue to next strategy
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

  async updateConfig(config: Partial<DeduplicationConfig>): Promise<void> {
    this.config = { ...this.config, ...config };
    logger.debug('DeduplicationCoordinator: Config updated', { config: this.config });
  }

  getConfig(): DeduplicationConfig {
    return { ...this.config };
  }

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
   * Get available strategies sorted by priority
   */
  getAvailableStrategies(): Array<{ name: string; priority: number; available: boolean }> {
    return this.strategies.map(strategy => ({
      name: strategy.getName(),
      priority: strategy.getPriority(),
      available: strategy.isAvailable()
    }));
  }

  /**
   * Set existing contacts (for testing)
   */
  setExistingContacts(contacts: Contact[]): void {
    // This is a temporary method for testing
    // In production, contacts would come from ContactService
    (this as any).existingContacts = contacts;
  }
}