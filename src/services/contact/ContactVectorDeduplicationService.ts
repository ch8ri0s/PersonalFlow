import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import { EmbeddingsService } from '../ai/EmbeddingsService';
import VectorStoreService from '../vector/VectorStoreService';
import { ContactService } from '../ContactService';
import { ContactCreationMonitoringService } from '../monitoring/ContactCreationMonitoringService';
import { getDeduplicationConfig, type DeduplicationConfig } from '../../config/deduplication.config';
import {
  UnifiedContactFormData,
  DuplicateCheckResult,
  DuplicateContact,
} from '../../renderer/src/types/UnifiedContactModal';
import { Contact } from '../../types';

export class ContactVectorDeduplicationService extends BaseService {
  private embeddingsService: EmbeddingsService;
  private vectorStore: VectorStoreService;
  private contactService: ContactService;
  private isIndexReady = false;
  private indexingInProgress = false;
  private config: DeduplicationConfig;

  constructor(
    embeddingsService: EmbeddingsService,
    vectorStore: VectorStoreService,
    contactService: ContactService,
    private monitoringService?: ContactCreationMonitoringService,
    private llmDeduplicationService?: any // Optional fallback to existing service
  ) {
    super('ContactVectorDeduplicationService');
    this.embeddingsService = embeddingsService;
    this.vectorStore = vectorStore;
    this.contactService = contactService;
    this.config = getDeduplicationConfig();
  }

  async initializeService(): Promise<void> {
    logger.info('Initializing ContactVectorDeduplicationService');
    
    // Vector store is already initialized in serviceManager, don't re-initialize
    if (!this.vectorStore.isReady()) {
      logger.warn('Vector store not ready, ContactVectorDeduplicationService will not be functional');
    }
    
    // Index existing contacts if configured
    if (this.config.vector.indexAllContacts && !this.isIndexReady) {
      // Don't block initialization, index in background
      this.indexExistingContacts().catch(error => {
        logger.error('Failed to index existing contacts', { error });
      });
    }
    
    this.isIndexReady = true;
    logger.info('ContactVectorDeduplicationService initialized');
  }

  /**
   * Index all existing contacts for vector search
   */
  private async indexExistingContacts(): Promise<void> {
    if (this.indexingInProgress) return;
    
    this.indexingInProgress = true;
    logger.info('Starting to index existing contacts for vector search');
    
    try {
      // Get all contacts
      const contactsResult = await this.contactService.getAll();
      
      if (!contactsResult.success || !contactsResult.data) {
        logger.warn('Failed to get all contacts for indexing:', { error: contactsResult.error });
        return;
      }

      const allContacts = contactsResult.data;
      logger.info(`Indexing ${allContacts.length} existing contacts`);
      
      let indexed = 0;
      const batchSize = 50;
      
      // Process in batches to avoid memory issues
      for (let i = 0; i < allContacts.length; i += batchSize) {
        const batch = allContacts.slice(i, i + batchSize);
        
        await Promise.all(
          batch.map(async (contact) => {
            try {
              // Generate embedding for contact
              const embedding = await this.embeddingsService.embedContact({
                first_name: contact.first_name,
                last_name: contact.last_name,
                emails: contact.emails as any,
                phones: contact.phones as any,
                company: contact.company || undefined,
                job_title: contact.job_title || undefined,
                notes: contact.notes || undefined,
              });
              
              // Store in vector index
              if (embedding.success && embedding.data) {
                await this.vectorStore.upsert(contact.id, embedding.data.values);
                indexed++;
              } else {
                logger.warn(`Failed to generate embedding for contact ${contact.id}`, { error: embedding.error });
                return;
              }
            } catch (error) {
              logger.warn(`Failed to index contact ${contact.id}`, { error });
            }
          })
        );
        
        logger.debug(`Indexed ${indexed}/${allContacts.length} contacts`);
      }
      
      logger.info(`Successfully indexed ${indexed} contacts for vector search`);
      this.isIndexReady = true;
    } catch (error) {
      logger.error('Failed to index existing contacts', { error });
      this.isIndexReady = false;
    } finally {
      this.indexingInProgress = false;
    }
  }

  /**
   * Check for duplicate contacts using vector similarity search
   */
  async checkForDuplicates(
    contactData: UnifiedContactFormData
  ): Promise<DuplicateCheckResult | null> {
    // Start monitoring
    const operationId = this.monitoringService
      ? await this.monitoringService.startOperation('duplicate_detection', {
          feature: 'vector-deduplication',
          fallbackUsed: false,
        })
      : null;

    try {
      if (!this.config.vector.enabled) {
        const result = {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'Vector deduplication disabled',
        };

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            result,
            undefined,
            { fallbackUsed: true }
          );
        }

        return result;
      }

      // Ensure vector store is ready
      if (!this.vectorStore.isReady()) {
        logger.warn('Vector store not ready, falling back to LLM deduplication');
        
        if (this.llmDeduplicationService) {
          const result = await this.llmDeduplicationService.checkForDuplicates(contactData);
          
          if (operationId && this.monitoringService) {
            await this.monitoringService.completeOperation(
              operationId,
              true,
              result,
              undefined,
              { fallbackUsed: true }
            );
          }
          
          return result;
        }
        
        return {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'Vector store not ready and no fallback available',
        };
      }

      logger.info('🔍 VECTOR DEDUPLICATION: Generating embedding for input contact');
      
      // Generate embedding for the input contact
      let inputEmbedding;
      try {
        logger.debug('🔍 VECTOR DEDUPLICATION: Calling embedContact with data', {
          hasEmbeddingsService: !!this.embeddingsService,
          contactData: {
            first_name: contactData.firstName,
            last_name: contactData.lastName,
            emailsCount: contactData.emails?.length || 0,
            phonesCount: contactData.phones?.length || 0,
            company: contactData.company
          }
        });
        
        const embeddingResult = await this.embeddingsService.embedContact({
          first_name: contactData.firstName,
          last_name: contactData.lastName,
          emails: contactData.emails,
          phones: contactData.phones,
          company: contactData.company,
          job_title: contactData.jobTitle,
          notes: contactData.notes,
        });
        
        if (!embeddingResult.success || !embeddingResult.data) {
          throw new Error(`Failed to generate embedding: ${embeddingResult.error || 'Unknown error'}`);
        }
        
        inputEmbedding = embeddingResult.data;
        
        logger.debug('🔍 VECTOR DEDUPLICATION: Embedding generated successfully', {
          hasDim: !!inputEmbedding?.dim,
          hasValues: !!inputEmbedding?.values,
          valuesLength: inputEmbedding?.values?.length
        });
      } catch (embeddingError) {
        logger.error('🔍 VECTOR DEDUPLICATION: Failed to generate embedding', {
          error: embeddingError instanceof Error ? embeddingError.message : String(embeddingError),
          stack: embeddingError instanceof Error ? embeddingError.stack : undefined,
          embeddingServiceType: typeof this.embeddingsService,
          contactDataKeys: Object.keys(contactData)
        });
        throw embeddingError;
      }

      logger.info('🔍 VECTOR DEDUPLICATION: Searching for similar contacts');
      
      // Search for similar contacts
      const config = getDeduplicationConfig();
      const similarContacts = await this.vectorStore.search(
        inputEmbedding.values,
        config.vector.topK
      );

      logger.info(`🔍 VECTOR DEDUPLICATION: Found ${similarContacts.length} similar contacts`, {
        topScores: similarContacts.slice(0, 3).map(c => c.score),
      });

      // Filter by similarity threshold
      const potentialDuplicates = similarContacts.filter(
        (match) => match.score >= config.vector.llmVerificationThreshold
      );

      if (potentialDuplicates.length === 0) {
        // If fallback is allowed, return null to let fuzzy matching strategies run
        if (this.config.strategy.allowFallback) {
          logger.info('🔍 VECTOR DEDUPLICATION: No matches above threshold, allowing fallback strategies', {
            highestScore: similarContacts[0]?.score || 0,
            llmThreshold: config.vector.llmVerificationThreshold
          });

          if (operationId && this.monitoringService) {
            await this.monitoringService.completeOperation(
              operationId,
              true,
              null,
              undefined,
              {
                cacheHit: false,
                confidenceScore: 0,
                duplicatesFound: 0,
                fallbackAllowed: true
              }
            );
          }
          return null; // Allow fallback strategies to run
        }

        // If fallback is not allowed, return definitive no-match result
        const result: DuplicateCheckResult = {
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
          reasoning: 'No similar contacts found in vector search',
        };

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

      // Get full contact data for potential duplicates
      const duplicateContacts: DuplicateContact[] = [];
      const definiteMatches: DuplicateContact[] = [];
      const borderlineCases: DuplicateContact[] = [];

      for (const match of potentialDuplicates) {
        const contactResult = await this.contactService.getById(match.id);
        if (!contactResult.success || !contactResult.data) continue;

        const contact = contactResult.data;

        const duplicate: DuplicateContact = {
          id: contact.id,
          name: `${contact.first_name || ''} ${contact.last_name || ''}`.trim(),
          email: (contact.emails as any)?.[0]?.value || contact.email || '',
          phone: (contact.phones as any)?.[0]?.value || contact.phone || '',
          company: contact.company || '',
          confidence: Math.round(match.score * 100),
          matchingFields: ['name', 'email'], // Vector similarity matching
        };

        if (match.score >= config.vector.similarityThreshold) {
          // High confidence duplicate
          definiteMatches.push(duplicate);
        } else if (
          config.vector.useLLMVerification &&
          match.score >= config.vector.llmVerificationThreshold
        ) {
          // Borderline case for LLM verification
          borderlineCases.push(duplicate);
        }
        
        duplicateContacts.push(duplicate);
      }

      // If we have definite matches, return immediately
      if (definiteMatches.length > 0) {
        const topMatch = definiteMatches[0];
        const result: DuplicateCheckResult = {
          hasDuplicates: true,
          confidence: topMatch.confidence,
          possibleDuplicates: definiteMatches,
          reasoning: `High similarity vector match found (${topMatch.confidence}% similarity)`,
        };

        logger.info('🔍 VECTOR DEDUPLICATION: Definite duplicate found', {
          confidence: topMatch.confidence,
          matchCount: definiteMatches.length,
        });

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            result,
            undefined,
            {
              cacheHit: false,
              confidenceScore: topMatch.confidence,
              duplicatesFound: definiteMatches.length,
            }
          );
        }

        return result;
      }

      // For borderline cases, optionally use LLM verification
      if (borderlineCases.length > 0 && this.llmDeduplicationService) {
        logger.info('🔍 VECTOR DEDUPLICATION: Using LLM for borderline verification', {
          borderlineCount: borderlineCases.length,
        });

        // Let LLM analyze the borderline cases more carefully
        const llmResult = await this.llmDeduplicationService.checkForDuplicates(
          contactData,
          borderlineCases.map(bc => {
            const nameParts = bc.name.split(' ');
            return {
              id: bc.id,
              first_name: nameParts[0] || '',
              last_name: nameParts.slice(1).join(' ') || '',
              email: bc.email,
              phone: bc.phone,
              company: bc.company,
            };
          })
        );

        if (operationId && this.monitoringService) {
          await this.monitoringService.completeOperation(
            operationId,
            true,
            llmResult,
            undefined,
            {
              cacheHit: false,
              confidenceScore: llmResult.confidence,
              duplicatesFound: llmResult.possibleDuplicates.length,
              llmVerified: true,
            }
          );
        }

        return llmResult;
      }

      // No duplicates found
      const result: DuplicateCheckResult = {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: duplicateContacts,
        reasoning: `Similarity below threshold (highest: ${
          potentialDuplicates[0]?.score 
            ? (potentialDuplicates[0].score * 100).toFixed(1) 
            : 0
        }%)`,
      };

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
    } catch (error) {
      logger.error('Error during vector duplicate check:', error as any);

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

      // Fall back to LLM if available
      if (this.llmDeduplicationService) {
        logger.info('Falling back to LLM deduplication due to vector error');
        return this.llmDeduplicationService.checkForDuplicates(contactData);
      }

      // Return safe fallback
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: `Vector deduplication check failed: ${errorMessage}`,
      };
    }
  }

  /**
   * Update vector index when a contact is created or updated
   */
  async updateContactVector(contact: Contact): Promise<void> {
    try {
      const embedding = await this.embeddingsService.embedContact({
        first_name: contact.first_name,
        last_name: contact.last_name,
        emails: contact.emails as any,
        phones: contact.phones as any,
        company: contact.company || undefined,
        job_title: contact.job_title || undefined,
        notes: contact.notes || undefined,
      });
      
      if (embedding.success && embedding.data) {
        await this.vectorStore.upsert(contact.id, embedding.data.values);
      } else {
        logger.warn(`Failed to generate embedding for contact ${contact.id}`, { error: embedding.error });
        return;
      }
      
      logger.debug(`Updated vector index for contact ${contact.id}`);
    } catch (error) {
      logger.warn(`Failed to update vector for contact ${contact.id}`, { error });
    }
  }

  /**
   * Remove contact from vector index
   */
  async removeContactVector(contactId: string): Promise<void> {
    try {
      await this.vectorStore.remove(contactId);
      logger.debug(`Removed contact ${contactId} from vector index`);
    } catch (error) {
      logger.warn(`Failed to remove vector for contact ${contactId}`, { error });
    }
  }

  /**
   * Update configuration
   */
  async updateConfig(newConfig: Partial<DeduplicationConfig>): Promise<void> {
    this.config = { ...this.config, ...newConfig };
    logger.info('Vector deduplication config updated', { config: this.config });
    
    // Re-index if needed
    if (newConfig.vector?.indexAllContacts && !this.isIndexReady) {
      await this.indexExistingContacts();
    }
  }

  /**
   * Get current configuration
   */
  getConfig(): DeduplicationConfig {
    return { ...this.config };
  }

  /**
   * Check if service is ready
   */
  isReady(): boolean {
    return this.isIndexReady && this.vectorStore.isReady();
  }
}

export default ContactVectorDeduplicationService;