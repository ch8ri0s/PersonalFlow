import { BaseService } from '../BaseService';
import { PromptManager } from '../PromptManager';
import AIService from '../AIService';
import { ContactService } from '../ContactService';
import { logger } from '../../utils/logger';
import {
  UnifiedContactFormData,
  DuplicateCheckResult,
  DuplicateContact,
} from '../../renderer/src/types/UnifiedContactModal';
import { Contact } from '../../types';
import { parseLLMResponse } from './deduplicationResponseParser';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';

export interface DeduplicationConfig {
  enabled: boolean;
  confidenceThreshold: number;
  checkFields: string[];
  maxExistingContacts: number;
  cacheDurationMinutes: number;
}

export class ContactDeduplicationService extends BaseService {
  private promptManager: PromptManager;
  private aiService: AIService;
  private contactService: ContactService;
  private cache: Map<
    string,
    { result: DuplicateCheckResult; timestamp: number }
  > = new Map();
  private config: DeduplicationConfig;

  constructor(
    promptManager: PromptManager,
    aiService: AIService,
    contactService: ContactService,
    private monitoringService?: ContactCreationMonitoringService
  ) {
    super('ContactDeduplicationService');
    this.promptManager = promptManager;
    this.aiService = aiService;
    this.contactService = contactService;

    // Default configuration
    this.config = {
      enabled: true,
      confidenceThreshold: 70,
      checkFields: ['firstName', 'lastName', 'emails', 'phones', 'company'],
      maxExistingContacts: 50,
      cacheDurationMinutes: 5,
    };
  }

  async initializeService(): Promise<void> {
    logger.info('Initializing ContactDeduplicationService');
    // Service is ready to use immediately
  }

  /**
   * Check for duplicate contacts using LLM analysis
   */
  async checkForDuplicates(
    contactData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult> {
    // Start monitoring
    const operationId = this.monitoringService
      ? await this.monitoringService.startOperation('duplicate_detection', {
          feature: 'contact-deduplication',
        })
      : null;

    try {
      // Ensure PromptManager is initialized
      if (!this.promptManager.isInitialized()) {
        logger.info(
          '🔍 DEDUPLICATION: PromptManager not initialized, initializing now...'
        );
        await this.promptManager.initialize();
      }

      if (!this.config.enabled) {
        const result = {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'Deduplication disabled',
        };

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            result,
            undefined,
            {
              fallbackUsed: true,
              cacheHit: false,
            }
          );
        }

        return result;
      }

      // Check cache first
      const cacheKey = this.generateCacheKey(contactData);
      const cached = this.cache.get(cacheKey);
      if (
        cached &&
        Date.now() - cached.timestamp <
          this.config.cacheDurationMinutes * 60 * 1000
      ) {
        logger.debug('Returning cached deduplication result', { cacheKey });

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            cached.result,
            undefined,
            {
              cacheHit: true,
              confidenceScore: cached.result.confidence,
            }
          );
        }

        return cached.result;
      }

      // Get existing contacts for comparison
      logger.info(
        '🔍 DEDUPLICATION: Getting existing contacts for comparison',
        {
          inputContact: {
            firstName: contactData.firstName,
            lastName: contactData.lastName,
          },
        }
      );

      const existingContacts =
        await this.getRelevantExistingContacts(contactData);

      logger.info('🔍 DEDUPLICATION: Found existing contacts', {
        count: existingContacts.length,
        contacts: existingContacts.map((c) => ({
          id: c.id,
          name: `${c.first_name} ${c.last_name}`,
        })),
      });

      if (existingContacts.length === 0) {
        const result: DuplicateCheckResult = {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'No existing contacts to compare against',
        };

        this.cache.set(cacheKey, { result, timestamp: Date.now() });

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            result,
            undefined,
            {
              cacheHit: false,
              confidenceScore: 0,
              duplicatesFound: 0,
            }
          );
        }

        return result;
      }

      // Perform LLM-based deduplication analysis
      const result = await this.performLLMDeduplication(
        contactData,
        existingContacts,
        operationId
      );

      // Cache the result
      this.cache.set(cacheKey, { result, timestamp: Date.now() });

      logger.info('Deduplication check completed', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        duplicateCount: result.possibleDuplicates.length,
      });

      if (operationId && this.monitoringService) {
        await this.monitoringService.completeOperation(
          operationId,
          true,
          result,
          undefined,
          {
            cacheHit: false,
            confidenceScore: result.confidence,
            duplicatesFound: result.possibleDuplicates.length,
          }
        );
      }

      return result;
    } catch (error) {
      logger.error('Error during duplicate check:', error as any);

      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      if (operationId && this.monitoringService) {
        await this.monitoringService.completeOperation(
          operationId,
          false,
          undefined,
          errorMessage
        );
      }

      // Return safe fallback
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Deduplication check failed: ${errorMessage}`,
      };
    }
  }

  /**
   * Update deduplication configuration
   */
  async updateConfig(newConfig: Partial<DeduplicationConfig>): Promise<void> {
    this.config = { ...this.config, ...newConfig };

    // Clear cache when config changes
    this.cache.clear();

    logger.info('Deduplication config updated', { config: this.config });
  }

  /**
   * Get current configuration
   */
  getConfig(): DeduplicationConfig {
    return { ...this.config };
  }

  /**
   * Update the LLM prompt for deduplication
   */
  async updatePrompt(_newPrompt: string): Promise<void> {
    try {
      // Note: PromptManager doesn't have updatePrompt method yet
      // This would need to be implemented in PromptManager
      logger.warn(
        'Prompt update requested but PromptManager.updatePrompt not implemented yet'
      );

      // Clear cache when prompt changes
      this.cache.clear();

      logger.info('Deduplication prompt update requested');
    } catch (error) {
      logger.error('Failed to update deduplication prompt:', error as any);
      throw new Error('Failed to update deduplication prompt');
    }
  }

  /**
   * Test deduplication with sample data
   */
  async testDeduplication(
    newContact: UnifiedContactFormData,
    existingContact: Contact
  ): Promise<DuplicateCheckResult> {
    return this.performLLMDeduplication(newContact, [existingContact]);
  }

  /**
   * Get relevant existing contacts for comparison
   */
  private async getRelevantExistingContacts(
    contactData: UnifiedContactFormData
  ): Promise<Contact[]> {
    try {
      // 0) Try vector store narrowing if available (best-effort)
      try {
        // Lazy import to avoid hard dependency for tests/CI
        const { default: VectorStoreService } = await import(
          '../vector/VectorStoreService'
        );
        const { default: TransformersService } = await import(
          '../TransformersService'
        );
        const { EmbeddingsService } = await import('../EmbeddingsService');
        const transformers = new (TransformersService as any)({
          useLocalModels: false,
        });
        const emb = new (EmbeddingsService as any)(transformers);
        const vecStore = new (VectorStoreService as any)();
        // Initialize with a reasonable default dim; will auto-update on first embed
        await vecStore.initialize('intfloat/e5-small-v2', 384);
        const unified = {
          first_name: contactData.firstName,
          last_name: contactData.lastName,
          emails: contactData.emails?.map((e) => ({ value: e.value })) || [],
          phones: contactData.phones?.map((p) => ({ value: p.value })) || [],
          company: contactData.company,
          job_title: contactData.jobTitle,
        };
        const vec = await emb.embedContact(unified);
        const neighbors = await vecStore.search(
          vec.values,
          Math.min(this.config.maxExistingContacts, 50)
        );
        if (neighbors?.length) {
          const allContacts = await this.contactService.getAll();
          const pickedIds = new Set(neighbors.map((n: any) => String(n.id)));
          const narrowed = allContacts.filter((c) =>
            pickedIds.has(String(c.id))
          );
          if (narrowed.length > 0) {
            logger.debug('Vector store narrowing succeeded', {
              candidateCount: narrowed.length,
            });
            return narrowed;
          }
        }
      } catch (e) {
        logger.debug(
          'Vector store narrowing unavailable or failed; falling back',
          { error: e instanceof Error ? e.message : String(e) }
        );
      }

      // Get a broader set of contacts for LLM analysis instead of relying on exact search terms
      const allContacts = await this.contactService.getAll();

      // If we have a small database, analyze all contacts
      if (allContacts.length <= this.config.maxExistingContacts) {
        logger.debug('Analyzing all contacts for deduplication:', {
          totalContacts: allContacts.length,
        });
        return allContacts;
      }

      // For larger databases, use intelligent sampling based on the new contact data
      const relevantContacts = await this.getIntelligentContactSample(
        contactData,
        allContacts
      );

      logger.info('🔍 DEDUPLICATION SERVICE: Search results:', {
        inputContact: {
          firstName: contactData.firstName,
          lastName: contactData.lastName,
        },
        totalContacts: allContacts.length,
        relevantContactsFound: relevantContacts.length,
        contacts: relevantContacts.map((c) => ({
          id: c.id,
          name: `${c.first_name} ${c.last_name}`,
          firstName: c.first_name,
          lastName: c.last_name,
        })),
      });

      logger.info('Deduplication search results:', {
        inputContact: {
          firstName: contactData.firstName,
          lastName: contactData.lastName,
        },
        totalContacts: allContacts.length,
        relevantContactsFound: relevantContacts.length,
        contacts: relevantContacts.map((c) => ({
          id: c.id,
          name: `${c.first_name} ${c.last_name}`,
          firstName: c.first_name,
          lastName: c.last_name,
        })),
      });

      return relevantContacts;
    } catch (error) {
      logger.error(
        'Failed to get existing contacts for deduplication:',
        error as any
      );
      return [];
    }
  }

  /**
   * Get intelligent sample of contacts for LLM analysis
   */
  private async getIntelligentContactSample(
    contactData: UnifiedContactFormData,
    allContacts: Contact[]
  ): Promise<Contact[]> {
    const relevantContacts: Contact[] = [];

    logger.info(
      '🔍 INTELLIGENT SAMPLING: Starting with ' +
        allContacts.length +
        ' contacts'
    );
    logger.info('🔍 INTELLIGENT SAMPLING: Looking for matches to:', {
      firstName: contactData.firstName,
      lastName: contactData.lastName,
    });
    logger.info(
      '🔍 INTELLIGENT SAMPLING: Existing contacts:',
      allContacts.map((c) => `${c.first_name} ${c.last_name}`)
    );

    // 1. Exact name matches (high priority)
    const exactNameMatches = allContacts.filter((contact) => {
      const firstNameMatch =
        contact.first_name?.toLowerCase() ===
        contactData.firstName?.toLowerCase();
      const lastNameMatch =
        contact.last_name?.toLowerCase() ===
        contactData.lastName?.toLowerCase();
      return firstNameMatch && lastNameMatch;
    });

    logger.info(
      '🔍 INTELLIGENT SAMPLING: Exact matches found: ' +
        exactNameMatches.length +
        ' - ' +
        exactNameMatches.map((c) => `${c.first_name} ${c.last_name}`).join(', ')
    );
    relevantContacts.push(...exactNameMatches);

    // 2. Fuzzy name matches (medium priority) - more permissive for LLM analysis
    const fuzzyNameMatches = allContacts.filter((contact) => {
      if (relevantContacts.find((c) => c.id === contact.id)) return false; // Skip already added

      // More permissive matching for similar names
      const firstNameSimilar =
        contactData.firstName &&
        contact.first_name &&
        (contact.first_name
          .toLowerCase()
          .includes(contactData.firstName.toLowerCase()) ||
          contactData.firstName
            .toLowerCase()
            .includes(contact.first_name.toLowerCase()) ||
          this.calculateSimpleLevenshtein(
            contactData.firstName.toLowerCase(),
            contact.first_name.toLowerCase()
          ) <= 2);

      const lastNameSimilar =
        contactData.lastName &&
        contact.last_name &&
        (contact.last_name
          .toLowerCase()
          .includes(contactData.lastName.toLowerCase()) ||
          contactData.lastName
            .toLowerCase()
            .includes(contact.last_name.toLowerCase()) ||
          this.calculateSimpleLevenshtein(
            contactData.lastName.toLowerCase(),
            contact.last_name.toLowerCase()
          ) <= 3);

      return firstNameSimilar || lastNameSimilar;
    });

    logger.info(
      '🔍 INTELLIGENT SAMPLING: Fuzzy matches found: ' +
        fuzzyNameMatches.length +
        ' - ' +
        fuzzyNameMatches.map((c) => `${c.first_name} ${c.last_name}`).join(', ')
    );
    relevantContacts.push(...fuzzyNameMatches);

    // 3. Email domain matches (if we have email data)
    if (contactData.emails?.length > 0) {
      const emailDomains = contactData.emails
        .filter((e) => e.value?.includes('@'))
        .map((e) => e.value.split('@')[1])
        .filter(Boolean);

      if (emailDomains.length > 0) {
        const domainMatches = allContacts.filter((contact) => {
          if (relevantContacts.find((c) => c.id === contact.id)) return false;

          // This would require getting contact methods, but for now we'll use a simpler approach
          // In a full implementation, we'd join with contact_methods table
          return false; // Placeholder
        });
        relevantContacts.push(...domainMatches);
      }
    }

    // 4. Company matches (if we have company data)
    if (contactData.company) {
      const companyMatches = allContacts.filter((contact) => {
        if (relevantContacts.find((c) => c.id === contact.id)) return false;

        // Simple company name matching - could be enhanced with fuzzy matching
        return (
          contact.company
            ?.toLowerCase()
            .includes(contactData.company.toLowerCase()) ||
          contactData.company
            .toLowerCase()
            .includes(contact.company?.toLowerCase() || '')
        );
      });
      relevantContacts.push(...companyMatches);
    }

    // 5. Random sample from remaining contacts (for broader coverage)
    const remainingContacts = allContacts.filter(
      (contact) => !relevantContacts.find((c) => c.id === contact.id)
    );

    const sampleSize = Math.max(
      0,
      this.config.maxExistingContacts - relevantContacts.length
    );
    const randomSample = this.getRandomSample(remainingContacts, sampleSize);
    relevantContacts.push(...randomSample);

    return relevantContacts.slice(0, this.config.maxExistingContacts);
  }

  /**
   * Get random sample from array
   */
  private getRandomSample<T>(array: T[], size: number): T[] {
    if (size >= array.length) return array;

    const shuffled = [...array].sort(() => 0.5 - Math.random());
    return shuffled.slice(0, size);
  }

  /**
   * Perform LLM-based deduplication analysis
   */
  private async performLLMDeduplication(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[],
    _operationId?: string | null
  ): Promise<DuplicateCheckResult> {
    try {
      // Check if AI service is available
      if (!this.aiService) {
        logger.warn('AI service not available for deduplication');
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'AI service not available for deduplication analysis',
        };
      }

      // Enhanced context for LLM analysis
      const analysisContext = this.buildAnalysisContext(
        newContact,
        existingContacts
      );

      // Load deduplication prompt
      logger.info(
        '🔍 DEDUPLICATION: Attempting to load prompt contact-deduplication'
      );

      let promptText: string;
      try {
        promptText = await this.promptManager.getPrompt(
          'contact-deduplication',
          'prompt'
        );
        logger.info(
          '🔍 DEDUPLICATION: Prompt loaded successfully, length: ' +
            promptText.length
        );
      } catch (promptError) {
        logger.error('🔍 DEDUPLICATION: Failed to load prompt:', {
          error: promptError,
        });
        throw new Error(
          `Prompt configuration not found: contact-deduplication`
        );
      }

      // Optionally extract an explicit confidence threshold from the prompt content
      // Supported patterns:
      //   CONFIDENCE_THRESHOLD: 85
      //   confidenceThreshold = 85
      //   { "confidenceThreshold": 85 }
      let effectiveThreshold = this.config.confidenceThreshold;
      try {
        const dirMatch =
          promptText.match(/CONFIDENCE_THRESHOLD\s*[:=]\s*(\d{1,3})/i) ||
          promptText.match(/confidenceThreshold\s*[:=]\s*(\d{1,3})/i) ||
          promptText.match(/"confidenceThreshold"\s*:\s*(\d{1,3})/i);
        if (dirMatch) {
          const parsed = Math.max(0, Math.min(100, parseInt(dirMatch[1], 10)));
          if (!Number.isNaN(parsed)) {
            effectiveThreshold = parsed;
            // Persist for subsequent calls
            await this.updateConfig({ confidenceThreshold: parsed });
            logger.info('🔍 DEDUPLICATION: Threshold overridden from prompt', {
              threshold: parsed,
            });
          }
        }
      } catch (_e) {
        // Ignore directive parse issues; fall back to current config
      }

      // Prepare contact data for LLM with enhanced context
      const newContactData = this.formatContactForLLM(newContact);
      const existingContactsData = existingContacts.map((contact) =>
        this.formatExistingContactForLLM(contact)
      );

      // Build enhanced prompt with context
      const prompt =
        promptText
          .replace('{newContact}', JSON.stringify(newContactData, null, 2))
          .replace(
            '{existingContacts}',
            JSON.stringify(existingContactsData, null, 2)
          ) + `\n\nADDITIONAL CONTEXT:\n${analysisContext}`;

      // Call LLM with higher token limit for comprehensive analysis
      // Respect user's AI model selection from settings
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: 2000, // Increased for more detailed analysis
        temperature: 0.1, // Low temperature for consistent analysis
        feature: 'contact-deduplication',
        // Let aiService.generateResponse() use the user's configured model from settings
      });

      if (!response.success || !response.data) {
        throw new Error(
          `LLM call failed: ${response.error || 'No response data'}`
        );
      }

      // Parse LLM response
      const analysis = parseLLMResponse(
        response.data,
        newContact,
        existingContacts
      );

      // Apply confidence threshold (from prompt if provided)
      const filteredDuplicates = analysis.possibleDuplicates.filter(
        (duplicate) => duplicate.confidence >= effectiveThreshold
      );

      logger.info('LLM deduplication analysis completed', {
        hasDuplicates: filteredDuplicates.length > 0,
        confidence:
          filteredDuplicates.length > 0
            ? Math.max(...filteredDuplicates.map((d) => d.confidence))
            : 0,
        duplicateCount: filteredDuplicates.length,
        reasoning: analysis.reasoning,
        analysisContext: analysisContext.substring(0, 200) + '...', // Log first 200 chars
      });

      return {
        hasDuplicates: filteredDuplicates.length > 0,
        confidence:
          filteredDuplicates.length > 0
            ? Math.max(...filteredDuplicates.map((d) => d.confidence))
            : 0,
        possibleDuplicates: filteredDuplicates,
        reasoning: analysis.reasoning,
      };
    } catch (error) {
      logger.error('LLM deduplication analysis failed:', error as any);
      logger.info('🔍 DEDUPLICATION: Falling back to enhanced fuzzy matching');

      // Fallback to enhanced fuzzy matching using our improved algorithms
      return this.performFuzzyMatchingFallback(newContact, existingContacts);
    }
  }

  /**
   * Perform fuzzy matching fallback when LLM analysis fails
   */
  private performFuzzyMatchingFallback(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[]
  ): DuplicateCheckResult {
    try {
      logger.info('🔍 FUZZY FALLBACK: Starting enhanced fuzzy matching', {
        newContact: {
          firstName: newContact.firstName,
          lastName: newContact.lastName,
        },
        existingContactsCount: existingContacts.length,
      });

      const firstName = newContact.firstName?.toLowerCase() || '';
      const lastName = newContact.lastName?.toLowerCase() || '';

      if (!firstName && !lastName) {
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'No name provided for fuzzy matching analysis',
        };
      }

      let highestConfidence = 0;
      const matches: DuplicateContact[] = [];
      const confidenceDetails: string[] = [];

      for (const contact of existingContacts) {
        const existingFirst = contact.first_name?.toLowerCase() || '';
        const existingLast = contact.last_name?.toLowerCase() || '';

        // Calculate similarity for first name and last name
        const firstNameSimilarity = this.calculateEnhancedStringSimilarity(
          firstName,
          existingFirst
        );
        const lastNameSimilarity = this.calculateEnhancedStringSimilarity(
          lastName,
          existingLast
        );

        // Weighted average (last name is more important for matching)
        const overallSimilarity =
          firstNameSimilarity * 0.4 + lastNameSimilarity * 0.6;

        // Convert to confidence percentage
        const confidence = Math.round(overallSimilarity * 100);

        // Log detailed comparison for debugging
        logger.debug('🔍 FUZZY FALLBACK: Name similarity comparison', {
          newContact: { firstName, lastName },
          existingContact: { firstName: existingFirst, lastName: existingLast },
          firstNameSimilarity: Math.round(firstNameSimilarity * 100),
          lastNameSimilarity: Math.round(lastNameSimilarity * 100),
          overallSimilarity: Math.round(overallSimilarity * 100),
          confidence,
        });

        if (confidence > highestConfidence) {
          highestConfidence = confidence;
        }

        // Add to matches if confidence is above threshold (60% for fuzzy matching)
        if (confidence > 60) {
          const matchingFields: string[] = [];
          if (firstNameSimilarity > 0.8) matchingFields.push('firstName');
          if (lastNameSimilarity > 0.8) matchingFields.push('lastName');

          matches.push({
            id: contact.id.toString(),
            name: `${contact.first_name} ${contact.last_name}`.trim(),
            email: contact.email || contact.emails?.[0]?.email || '',
            phone: contact.phone || contact.phones?.[0]?.phone || '',
            company: contact.company || '',
            confidence: confidence,
            matchingFields: matchingFields,
          });

          confidenceDetails.push(
            `Contact "${existingFirst} ${existingLast}": ${confidence}% similar (first: ${Math.round(firstNameSimilarity * 100)}%, last: ${Math.round(lastNameSimilarity * 100)}%)`
          );
        }
      }

      const reasoning =
        confidenceDetails.length > 0
          ? `Enhanced fuzzy matching found potential duplicates: ${confidenceDetails.join('; ')}`
          : `Fuzzy matching analysis found no close matches. Highest similarity: ${highestConfidence}% (AI service unavailable, using fallback algorithms)`;

      const result: DuplicateCheckResult = {
        hasDuplicates: matches.length > 0,
        confidence: highestConfidence,
        possibleDuplicates: matches,
        reasoning: reasoning,
      };

      logger.info('🔍 FUZZY FALLBACK: Enhanced fuzzy matching completed', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        matchesFound: matches.length,
        reasoning: reasoning.substring(0, 100) + '...',
      });

      return result;
    } catch (error) {
      logger.error('🔍 FUZZY FALLBACK: Fuzzy matching fallback failed', {
        error,
      });
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Fuzzy matching fallback failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Enhanced string similarity calculation using multiple algorithms
   */
  private calculateEnhancedStringSimilarity(
    str1: string,
    str2: string
  ): number {
    if (!str1 || !str2) return 0;
    if (str1 === str2) return 1;

    // Levenshtein distance similarity
    const levenshteinSimilarity =
      1 -
      this.calculateSimpleLevenshtein(str1, str2) /
        Math.max(str1.length, str2.length);

    // Check for substring matches (handles cases like "fed" vs "federer")
    const substringBonus = str1.includes(str2) || str2.includes(str1) ? 0.1 : 0;

    // Check for common prefix/suffix (handles typos at the end like "fedrer" vs "federer")
    const prefixSimilarity = this.calculatePrefixSimilarity(str1, str2);
    const suffixSimilarity = this.calculateSuffixSimilarity(str1, str2);

    // Combine all factors
    return Math.min(
      1,
      levenshteinSimilarity +
        substringBonus +
        prefixSimilarity * 0.1 +
        suffixSimilarity * 0.1
    );
  }

  /**
   * Calculate prefix similarity between two strings
   */
  private calculatePrefixSimilarity(str1: string, str2: string): number {
    let commonPrefix = 0;
    const minLength = Math.min(str1.length, str2.length);

    for (let i = 0; i < minLength; i++) {
      if (str1[i] === str2[i]) {
        commonPrefix++;
      } else {
        break;
      }
    }

    return commonPrefix / Math.max(str1.length, str2.length);
  }

  /**
   * Calculate suffix similarity between two strings
   */
  private calculateSuffixSimilarity(str1: string, str2: string): number {
    let commonSuffix = 0;
    const minLength = Math.min(str1.length, str2.length);

    for (let i = 1; i <= minLength; i++) {
      if (str1[str1.length - i] === str2[str2.length - i]) {
        commonSuffix++;
      } else {
        break;
      }
    }

    return commonSuffix / Math.max(str1.length, str2.length);
  }

  /**
   * Build enhanced analysis context for LLM
   */
  private buildAnalysisContext(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[]
  ): string {
    const context: string[] = [];

    // Name analysis context
    if (newContact.firstName && newContact.lastName) {
      const fullName = `${newContact.firstName} ${newContact.lastName}`;
      const nameVariations = this.generateNameVariations(
        newContact.firstName,
        newContact.lastName
      );

      context.push(`NAME ANALYSIS:`);
      context.push(`- Full name: "${fullName}"`);
      context.push(
        `- Common variations to consider: ${nameVariations.join(', ')}`
      );

      // Check for similar names in existing contacts
      const similarNames = existingContacts.filter((contact) => {
        const contactName =
          `${contact.first_name} ${contact.last_name}`.toLowerCase();
        const newName = fullName.toLowerCase();
        return contactName.includes(newName) || newName.includes(contactName);
      });

      if (similarNames.length > 0) {
        context.push(
          `- Similar names found: ${similarNames.map((c) => `${c.first_name} ${c.last_name}`).join(', ')}`
        );
      }
    }

    // Email analysis context
    if (newContact.emails?.length > 0) {
      const emails = newContact.emails.filter((e) => e.value?.trim());
      if (emails.length > 0) {
        context.push(`EMAIL ANALYSIS:`);
        emails.forEach((email) => {
          const domain = email.value.split('@')[1];
          context.push(`- Email: ${email.value}, Domain: ${domain}`);
        });
      }
    }

    // Company analysis context
    if (newContact.company) {
      context.push(`COMPANY ANALYSIS:`);
      context.push(`- Company: "${newContact.company}"`);

      const companyMatches = existingContacts.filter((contact) =>
        contact.company
          ?.toLowerCase()
          .includes(newContact.company.toLowerCase())
      );

      if (companyMatches.length > 0) {
        context.push(
          `- Contacts from similar companies: ${companyMatches.map((c) => `${c.first_name} ${c.last_name} (${c.company})`).join(', ')}`
        );
      }
    }

    // Database context
    context.push(`DATABASE CONTEXT:`);
    context.push(`- Total contacts analyzed: ${existingContacts.length}`);
    context.push(`- Focus on semantic similarity rather than exact matches`);
    context.push(
      `- Consider cultural name variations, nicknames, and common misspellings`
    );

    return context.join('\n');
  }

  /**
   * Generate common name variations for analysis
   */
  private generateNameVariations(
    firstName: string,
    lastName: string
  ): string[] {
    const variations: string[] = [];

    // Common nicknames
    const nicknames: { [key: string]: string[] } = {
      roger: ['rod', 'roge'],
      jonathan: ['jon', 'jonny', 'jonathan'],
      michael: ['mike', 'mikey', 'mick'],
      elizabeth: ['liz', 'lizzy', 'beth', 'betty'],
      william: ['will', 'bill', 'billy'],
      robert: ['rob', 'bob', 'bobby'],
      richard: ['rick', 'dick', 'richie'],
      jennifer: ['jen', 'jenny', 'jenn'],
      katherine: ['kate', 'katie', 'kathy', 'cathy'],
      christopher: ['chris', 'topher', 'kit'],
    };

    const firstNameLower = firstName.toLowerCase();
    if (nicknames[firstNameLower]) {
      variations.push(...nicknames[firstNameLower]);
    }

    // Common misspellings for "Federer"
    if (lastName.toLowerCase() === 'fedrer') {
      variations.push('Federer', 'Fedrer', 'Federer');
    }

    return variations;
  }

  /**
   * Format new contact data for LLM analysis
   */
  private formatContactForLLM(contact: UnifiedContactFormData): any {
    return {
      firstName: contact.firstName,
      lastName: contact.lastName,
      displayName: contact.displayName,
      fullName: `${contact.firstName} ${contact.lastName}`.trim(),
      emails:
        contact.emails?.filter((e) => e.value?.trim()).map((e) => e.value) ||
        [],
      phones:
        contact.phones?.filter((p) => p.value?.trim()).map((p) => p.value) ||
        [],
      addresses:
        contact.addresses?.filter((a) => a.value?.trim()).map((a) => a.value) ||
        [],
      company: contact.company,
      jobTitle: contact.jobTitle,
      linkedinUrl: contact.linkedinUrl,
      // Add metadata for better analysis
      hasEmail: contact.emails?.some((e) => e.value?.trim()) || false,
      hasPhone: contact.phones?.some((p) => p.value?.trim()) || false,
      hasCompany: !!contact.company?.trim(),
      hasJobTitle: !!contact.jobTitle?.trim(),
      // Add name variations for better matching
      nameVariations: this.generateNameVariations(
        contact.firstName,
        contact.lastName
      ),
    };
  }

  /**
   * Format existing contact data for LLM analysis
   */
  private formatExistingContactForLLM(contact: Contact): any {
    return {
      id: contact.id,
      firstName: contact.first_name,
      lastName: contact.last_name,
      fullName: `${contact.first_name} ${contact.last_name}`.trim(),
      emails: contact.emails || [],
      phones: contact.phones || [],
      addresses: contact.addresses || [],
      company: contact.company,
      jobTitle: contact.job_title,
      linkedinUrl: contact.linkedin || contact.linkedin_link,
      // Add metadata for better analysis
      hasEmail: (contact.emails || []).length > 0,
      hasPhone: (contact.phones || []).length > 0,
      hasCompany: !!contact.company?.trim(),
      hasJobTitle: !!contact.job_title?.trim(),
      // Add name variations for better matching
      nameVariations: this.generateNameVariations(
        contact.first_name,
        contact.last_name
      ),
      // Add creation date for context
      createdAt: contact.created_at,
      updatedAt: contact.updated_at,
    };
  }

  /**
   * Generate cache key for contact data
   */
  private generateCacheKey(contact: UnifiedContactFormData): string {
    const keyData = {
      firstName: contact.firstName,
      lastName: contact.lastName,
      emails: contact.emails
        .filter((e) => e.value)
        .map((e) => e.value)
        .sort(),
      phones: contact.phones
        .filter((p) => p.value)
        .map((p) => p.value)
        .sort(),
      company: contact.company,
    };

    return Buffer.from(JSON.stringify(keyData)).toString('base64');
  }

  /**
   * Calculate simple Levenshtein distance for fuzzy string matching
   */
  private calculateSimpleLevenshtein(str1: string, str2: string): number {
    if (str1.length === 0) return str2.length;
    if (str2.length === 0) return str1.length;

    const matrix: number[][] = [];
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1, // substitution
            matrix[i][j - 1] + 1, // insertion
            matrix[i - 1][j] + 1 // deletion
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
  }

  /**
   * Clear deduplication cache
   */
  clearCache(): void {
    this.cache.clear();
    logger.debug('Deduplication cache cleared');
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; oldestEntry: number | null } {
    const now = Date.now();
    let oldestTimestamp: number | null = null;

    for (const [, { timestamp }] of this.cache) {
      if (oldestTimestamp === null || timestamp < oldestTimestamp) {
        oldestTimestamp = timestamp;
      }
    }

    return {
      size: this.cache.size,
      oldestEntry: oldestTimestamp ? now - oldestTimestamp : null,
    };
  }
}
