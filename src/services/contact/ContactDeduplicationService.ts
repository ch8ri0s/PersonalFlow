import { BaseService } from '../BaseService';
import { PromptManager } from '../PromptManager';
import AIService from '../AIService';
import { ContactService } from '../ContactService';
import { logger } from '../../utils/logger';
import {
  UnifiedContactFormData,
  DuplicateCheckResult,
  DuplicateContact,
  DeduplicationServiceConfig
} from '../../renderer/src/types/UnifiedContactModal';
import { Contact } from '../../types';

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
  private cache: Map<string, { result: DuplicateCheckResult; timestamp: number }> = new Map();
  private config: DeduplicationConfig;

  constructor(
    promptManager: PromptManager,
    aiService: AIService,
    contactService: ContactService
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
      cacheDurationMinutes: 5
    };
  }

  async initializeService(): Promise<void> {
    logger.info('Initializing ContactDeduplicationService');
    // Service is ready to use immediately
  }

  /**
   * Check for duplicate contacts using LLM analysis
   */
  async checkForDuplicates(contactData: UnifiedContactFormData): Promise<DuplicateCheckResult> {
    if (!this.config.enabled) {
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Deduplication disabled'
      };
    }

    try {
      // Check cache first
      const cacheKey = this.generateCacheKey(contactData);
      const cached = this.cache.get(cacheKey);
      if (cached && (Date.now() - cached.timestamp) < (this.config.cacheDurationMinutes * 60 * 1000)) {
        logger.debug('Returning cached deduplication result', { cacheKey });
        return cached.result;
      }

      // Get existing contacts for comparison
      const existingContacts = await this.getRelevantExistingContacts(contactData);
      
      if (existingContacts.length === 0) {
        const result: DuplicateCheckResult = {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'No existing contacts to compare against'
        };
        
        this.cache.set(cacheKey, { result, timestamp: Date.now() });
        return result;
      }

      // Perform LLM-based deduplication analysis
      const result = await this.performLLMDeduplication(contactData, existingContacts);
      
      // Cache the result
      this.cache.set(cacheKey, { result, timestamp: Date.now() });
      
      logger.info('Deduplication check completed', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        duplicateCount: result.possibleDuplicates.length
      });

      return result;
    } catch (error) {
      logger.error('Error during duplicate check:', error as any);
      
      // Return safe fallback
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Deduplication check failed: ${error instanceof Error ? error.message : 'Unknown error'}`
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
  async updatePrompt(newPrompt: string): Promise<void> {
    try {
      // Note: PromptManager doesn't have updatePrompt method yet
      // This would need to be implemented in PromptManager
      logger.warn('Prompt update requested but PromptManager.updatePrompt not implemented yet');
      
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
  private async getRelevantExistingContacts(contactData: UnifiedContactFormData): Promise<Contact[]> {
    try {
      const searchTerms: string[] = [];
      
      // Add name-based search terms
      if (contactData.firstName) searchTerms.push(contactData.firstName);
      if (contactData.lastName) searchTerms.push(contactData.lastName);
      
      // Add email-based search terms
      contactData.emails.forEach(email => {
        if (email.value) {
          searchTerms.push(email.value);
          // Add domain for broader matching
          const domain = email.value.split('@')[1];
          if (domain) searchTerms.push(domain);
        }
      });
      
      // Add phone-based search terms
      contactData.phones.forEach(phone => {
        if (phone.value) {
          // Normalize phone number for search
          const normalized = phone.value.replace(/[\s\-()]/g, '');
          searchTerms.push(normalized);
        }
      });
      
      // Add company-based search
      if (contactData.company) {
        searchTerms.push(contactData.company);
      }

      // Search for contacts using multiple criteria
      const contacts: Contact[] = [];
      
      for (const term of searchTerms.slice(0, 3)) { // Limit search terms to avoid too many queries
        try {
          const searchResults = await this.contactService.searchContacts(term);
          
          // Add unique contacts
          searchResults.forEach(contact => {
            if (!contacts.find(c => c.id === contact.id)) {
              contacts.push(contact);
            }
          });
          
          if (contacts.length >= this.config.maxExistingContacts) {
            break;
          }
        } catch (searchError) {
          logger.warn('Search failed for term:', { term, error: searchError });
        }
      }

      return contacts.slice(0, this.config.maxExistingContacts);
    } catch (error) {
      logger.error('Failed to get existing contacts for deduplication:', error as any);
      return [];
    }
  }

  /**
   * Perform LLM-based deduplication analysis
   */
  private async performLLMDeduplication(
    newContact: UnifiedContactFormData,
    existingContacts: Contact[]
  ): Promise<DuplicateCheckResult> {
    try {
      // Load deduplication prompt
      const promptText = await this.promptManager.getPrompt('contact-deduplication', 'prompt');
      
      // Prepare contact data for LLM
      const newContactData = this.formatContactForLLM(newContact);
      const existingContactsData = existingContacts.map(contact => this.formatExistingContactForLLM(contact));
      
      // Build prompt with data
      const prompt = promptText
        .replace('{newContact}', JSON.stringify(newContactData, null, 2))
        .replace('{existingContacts}', JSON.stringify(existingContactsData, null, 2));

      // Call LLM
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: 1000,
        temperature: 0.1, // Low temperature for consistent analysis
        model: 'gpt-4' // Use more capable model for complex analysis
      });

      if (!response.success || !response.data) {
        throw new Error(`LLM call failed: ${response.error || 'No response data'}`);
      }

      // Parse LLM response
      const analysis = this.parseLLMResponse(response.data);
      
      // Apply confidence threshold
      const filteredDuplicates = analysis.possibleDuplicates.filter(
        duplicate => duplicate.confidence >= this.config.confidenceThreshold
      );

      return {
        hasDuplicates: filteredDuplicates.length > 0,
        confidence: filteredDuplicates.length > 0 ? Math.max(...filteredDuplicates.map(d => d.confidence)) : 0,
        possibleDuplicates: filteredDuplicates,
        reasoning: analysis.reasoning
      };
    } catch (error) {
      logger.error('LLM deduplication analysis failed:', error as any);
      throw new Error('Failed to perform deduplication analysis');
    }
  }

  /**
   * Format new contact data for LLM analysis
   */
  private formatContactForLLM(contact: UnifiedContactFormData): any {
    return {
      firstName: contact.firstName,
      lastName: contact.lastName,
      displayName: contact.displayName,
      emails: contact.emails.filter(e => e.value).map(e => e.value),
      phones: contact.phones.filter(p => p.value).map(p => p.value),
      addresses: contact.addresses.filter(a => a.value).map(a => a.value),
      company: contact.company,
      jobTitle: contact.jobTitle,
      linkedinUrl: contact.linkedinUrl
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
      emails: contact.emails || [],
      phones: contact.phones || [],
      addresses: contact.addresses || [],
      company: contact.company,
      jobTitle: contact.job_title,
      linkedinUrl: contact.linkedin || contact.linkedin_link
    };
  }

  /**
   * Parse LLM response into structured result
   */
  private parseLLMResponse(response: string): DuplicateCheckResult {
    try {
      // Extract JSON from response
      const jsonMatch = response.match(/```json\n(.*?)\n```/s);
      if (!jsonMatch) {
        throw new Error('No JSON found in LLM response');
      }

      const parsed = JSON.parse(jsonMatch[1]);
      
      // Validate response structure
      if (typeof parsed.hasDuplicates !== 'boolean' || typeof parsed.confidence !== 'number') {
        throw new Error('Invalid response structure from LLM');
      }

      return {
        hasDuplicates: parsed.hasDuplicates,
        confidence: Math.min(100, Math.max(0, parsed.confidence)), // Clamp to 0-100
        possibleDuplicates: (parsed.possibleDuplicates || []).map((dup: any) => ({
          id: dup.id || '',
          name: dup.name || '',
          email: dup.email || '',
          phone: dup.phone || '',
          company: dup.company || '',
          confidence: Math.min(100, Math.max(0, dup.confidence || 0)),
          matchingFields: dup.matchingFields || [],
          reasoning: dup.reasoning || ''
        } as DuplicateContact)),
        reasoning: parsed.reasoning || 'No reasoning provided'
      };
    } catch (error) {
      logger.error('Failed to parse LLM response:', { response, error: error as any });
      
      // Fallback parsing attempt
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Failed to parse LLM response: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  /**
   * Generate cache key for contact data
   */
  private generateCacheKey(contact: UnifiedContactFormData): string {
    const keyData = {
      firstName: contact.firstName,
      lastName: contact.lastName,
      emails: contact.emails.filter(e => e.value).map(e => e.value).sort(),
      phones: contact.phones.filter(p => p.value).map(p => p.value).sort(),
      company: contact.company
    };
    
    return Buffer.from(JSON.stringify(keyData)).toString('base64');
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
      oldestEntry: oldestTimestamp ? now - oldestTimestamp : null
    };
  }
}