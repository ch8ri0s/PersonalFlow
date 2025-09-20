import { Contact } from '../../../../types';
import { UnifiedContactFormData, DuplicateCheckResult, DuplicateContact } from '../../../../renderer/src/types/UnifiedContactModal';
import { IVectorDeduplicationStrategy, DeduplicationConfig } from '../interfaces';
import { DeduplicationConstants } from '../constants';
import { logger } from '../../../../utils/logger';

/**
 * Vector embedding strategy for contact deduplication
 * Uses semantic similarity via vector embeddings for high-quality duplicate detection
 */
export class VectorEmbeddingStrategy implements IVectorDeduplicationStrategy {
  private initialized = false;
  private vectorService: any = null;
  private embeddingService: any = null;

  constructor(
    private vectorStoreService?: any,
    private embeddingsService?: any
  ) {}

  async initialize(): Promise<void> {
    try {
      // Try to initialize vector services
      if (this.vectorStoreService) {
        try {
          await this.vectorStoreService.initialize();
          this.vectorService = this.vectorStoreService;
        } catch (vectorError) {
          logger.warn('VectorEmbeddingStrategy: Vector store service failed to initialize', { error: vectorError });
          // Continue without vector service
        }
      }

      if (this.embeddingsService) {
        this.embeddingService = this.embeddingsService;
      }

      this.initialized = true;
      logger.debug('VectorEmbeddingStrategy: Initialized successfully', {
        hasVectorService: !!this.vectorService,
        hasEmbeddingService: !!this.embeddingService
      });
    } catch (error) {
      logger.warn('VectorEmbeddingStrategy: Failed to initialize', { error });
      this.initialized = false;
      // Don't throw - this strategy is optional
    }
  }

  isAvailable(): boolean {
    return this.initialized && this.vectorService && this.embeddingService;
  }

  getPriority(): number {
    return DeduplicationConstants.STRATEGY_PRIORITIES.VECTOR_EMBEDDING;
  }

  getName(): string {
    return 'VectorEmbedding';
  }

  async checkForDuplicates(
    contactData: UnifiedContactFormData,
    existingContacts: Contact[],
    config: DeduplicationConfig
  ): Promise<DuplicateCheckResult> {
    if (!this.isAvailable()) {
      throw new Error('Vector embedding strategy not available');
    }

    try {
      logger.info('VectorEmbeddingStrategy: Starting semantic similarity analysis', {
        newContact: {
          firstName: contactData.firstName,
          lastName: contactData.lastName
        },
        existingContactsCount: existingContacts.length
      });

      // Generate embedding for the new contact
      const contactEmbedding = await this.generateEmbedding(contactData);
      
      // Find similar contacts using vector similarity
      const maxResults = Math.min(
        config.maxExistingContacts,
        DeduplicationConstants.CONTACT_LIMITS.MAX_VECTOR_CANDIDATES
      );
      
      const similarContacts = await this.findSimilarContacts(contactEmbedding, maxResults);
      
      // Filter by confidence threshold and map to DuplicateContact format
      const possibleDuplicates: DuplicateContact[] = [];
      let highestConfidence = 0;

      for (const similar of similarContacts) {
        const confidence = Math.round(similar.similarity * 100);
        
        if (confidence > highestConfidence) {
          highestConfidence = confidence;
        }

        if (confidence >= config.confidenceThreshold) {
          // Find the full contact details
          const contact = existingContacts.find(c => c.id.toString() === similar.contactId);
          if (contact) {
            possibleDuplicates.push({
              id: contact.id.toString(),
              name: `${contact.first_name} ${contact.last_name}`.trim(),
              email: contact.email || (contact.emails?.[0]?.email) || '',
              phone: contact.phone || (contact.phones?.[0]?.phone) || '',
              company: contact.company || '',
              confidence: confidence,
              matchingFields: this.determineMatchingFields(contactData, contact, similar.similarity)
            });
          }
        }
      }

      const reasoning = possibleDuplicates.length > 0
        ? `Vector embeddings detected ${possibleDuplicates.length} semantic matches with ${highestConfidence}% highest confidence`
        : `Vector embedding analysis found no close semantic matches. Highest similarity: ${highestConfidence}%`;

      const result: DuplicateCheckResult = {
        hasDuplicates: possibleDuplicates.length > 0,
        confidence: possibleDuplicates.length > 0 
          ? Math.max(...possibleDuplicates.map(d => d.confidence))
          : highestConfidence,
        possibleDuplicates: possibleDuplicates,
        reasoning: reasoning
      };

      logger.info('VectorEmbeddingStrategy: Analysis completed', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        matchesFound: possibleDuplicates.length
      });

      return result;
    } catch (error) {
      logger.error('VectorEmbeddingStrategy: Analysis failed', { error });
      throw error;
    }
  }

  async generateEmbedding(contactData: UnifiedContactFormData): Promise<number[]> {
    if (!this.embeddingService) {
      throw new Error('Embedding service not available');
    }

    // Create a text representation of the contact for embedding
    const contactText = this.createContactText(contactData);
    
    try {
      const embedding = await this.embeddingService.generateEmbedding(contactText);
      return Array.isArray(embedding) ? embedding : embedding.values || [];
    } catch (error) {
      logger.error('VectorEmbeddingStrategy: Failed to generate embedding', { error, contactText });
      throw error;
    }
  }

  async findSimilarContacts(
    embedding: number[],
    maxResults: number
  ): Promise<Array<{ contactId: string; similarity: number }>> {
    if (!this.vectorService || !this.vectorService.findSimilarContacts) {
      throw new Error('Vector service findSimilarContacts method not available');
    }

    try {
      const results = await this.vectorService.findSimilarContacts(embedding, {
        limit: maxResults,
        threshold: DeduplicationConstants.VECTOR.SIMILARITY_THRESHOLD
      });

      return results.map((result: any) => ({
        contactId: result.contactId || result.id,
        similarity: result.similarity || result.score || 0
      }));
    } catch (error) {
      logger.error('VectorEmbeddingStrategy: Failed to find similar contacts', { error });
      throw error;
    }
  }

  /**
   * Create a text representation of contact data for embedding generation
   */
  private createContactText(contactData: UnifiedContactFormData): string {
    const parts: string[] = [];

    // Add name components
    if (contactData.firstName) parts.push(contactData.firstName);
    if (contactData.lastName) parts.push(contactData.lastName);
    if (contactData.displayName && contactData.displayName !== `${contactData.firstName} ${contactData.lastName}`.trim()) {
      parts.push(contactData.displayName);
    }

    // Add email domains for context
    if (contactData.emails?.length) {
      const domains = contactData.emails
        .map(e => e.value.split('@')[1])
        .filter(Boolean)
        .filter((domain, index, arr) => arr.indexOf(domain) === index); // unique domains
      parts.push(...domains);
    }

    // Add company information
    if (contactData.company) parts.push(contactData.company);
    if (contactData.jobTitle) parts.push(contactData.jobTitle);

    // Add phone area codes for regional context
    if (contactData.phones?.length) {
      const areaCodes = contactData.phones
        .map(p => p.value.replace(/\D/g, '').substring(0, 3))
        .filter(code => code.length === 3)
        .filter((code, index, arr) => arr.indexOf(code) === index); // unique area codes
      parts.push(...areaCodes);
    }

    return parts.join(' ').trim();
  }

  /**
   * Determine which fields are contributing to the match
   */
  private determineMatchingFields(
    newContact: UnifiedContactFormData,
    existingContact: Contact,
    similarity: number
  ): string[] {
    const matchingFields: string[] = [];

    // High similarity suggests semantic matching across multiple fields
    if (similarity > 0.9) {
      matchingFields.push('semanticProfile');
    }

    // Check for specific field similarities
    if (newContact.firstName?.toLowerCase() === existingContact.first_name?.toLowerCase()) {
      matchingFields.push('firstName');
    }
    if (newContact.lastName?.toLowerCase() === existingContact.last_name?.toLowerCase()) {
      matchingFields.push('lastName');
    }

    // Check email domain similarity
    const newEmailDomains = newContact.emails?.map(e => e.value.split('@')[1].toLowerCase()) || [];
    const existingEmailDomains = [
      existingContact.email?.split('@')[1]?.toLowerCase(),
      ...(existingContact.emails?.map(e => e.email?.split('@')[1]?.toLowerCase()) || [])
    ].filter(Boolean);

    if (newEmailDomains.some(domain => existingEmailDomains.includes(domain))) {
      matchingFields.push('emailDomain');
    }

    // Check company similarity
    if (newContact.company && existingContact.company) {
      const normalizedNew = newContact.company.toLowerCase().replace(/[^\w]/g, '');
      const normalizedExisting = existingContact.company.toLowerCase().replace(/[^\w]/g, '');
      if (normalizedNew.includes(normalizedExisting) || normalizedExisting.includes(normalizedNew)) {
        matchingFields.push('company');
      }
    }

    return matchingFields.length > 0 ? matchingFields : ['semanticSimilarity'];
  }
}