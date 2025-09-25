/**
 * ContactDeduplicationService - Standalone Deduplication
 *
 * Handles contact deduplication with fuzzy matching (always available)
 * and optional vector-based similarity when AI services are available.
 * Provides merge operations and conflict resolution.
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { ContactCoreService } from './ContactCoreService';
import type {
  EmbeddingsService,
  VectorStoreService,
  AIService,
} from './AIServiceTypes';

export interface DuplicateResult {
  contact: Contact;
  confidence: number;
  matchType: 'exact' | 'fuzzy' | 'vector';
  matchedFields: string[];
}

export interface DuplicationCheckResult {
  hasDuplicates: boolean;
  duplicates: DuplicateResult[];
  suggestedAction: 'create_new' | 'merge' | 'skip';
}

export interface MergeConflict {
  field: string;
  primaryValue: any;
  duplicateValue: any;
  resolution?: 'use_primary' | 'use_duplicate' | 'combine';
}

export interface MergeOptions {
  strategy: 'primary_wins' | 'duplicate_wins' | 'newest_wins' | 'manual';
  conflictResolutions?: MergeConflict[];
}

/**
 * Service for contact deduplication with graceful fallback
 */
export class ContactDeduplicationService extends BaseService {
  private hasVectorSupport = false;

  constructor(
    private contactCore: ContactCoreService,
    private embeddingsService?: EmbeddingsService,
    private vectorStore?: VectorStoreService,
    private aiService?: AIService
  ) {
    super('ContactDeduplicationService');
    this.checkVectorSupport();
  }

  private checkVectorSupport(): void {
    this.hasVectorSupport = !!(this.embeddingsService && this.vectorStore);
    logger.info('ContactDeduplicationService vector support:', {
      hasVectorSupport: this.hasVectorSupport,
    });
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.contactCore.initialize();
      this.initialized = true;
      logger.info('ContactDeduplicationService initialized', {
        vectorSupport: this.hasVectorSupport,
        aiSupport: !!this.aiService,
      });
    } catch (error) {
      logger.error('ContactDeduplicationService initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // Core Deduplication (Always Available)
  // ============================================

  /**
   * Find duplicates using the best available strategy
   */
  async findDuplicates(
    contact: Partial<Contact>
  ): Promise<ServiceResult<DuplicateResult[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const strategy = await this.getDuplicationStrategy();
        logger.debug('Using deduplication strategy:', { strategy });

        if (strategy === 'vector' && this.hasVectorSupport) {
          return await this.findDuplicatesWithVectors(contact);
        }

        return await this.findDuplicatesWithFuzzyMatching(contact);
      },
      createErrorContext('findDuplicates', 'ContactDeduplicationService', {
        contact,
      }),
      'Duplicate Detection'
    );
  }

  /**
   * Check for duplicates and suggest action
   */
  async checkDuplicate(
    contact: Partial<Contact>
  ): Promise<ServiceResult<DuplicationCheckResult>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const duplicatesResult = await this.findDuplicates(contact);
        if (!duplicatesResult.success || !duplicatesResult.data) {
          return ServiceResultBuilder.error('Failed to find duplicates');
        }

        const duplicates = duplicatesResult.data;
        const hasDuplicates = duplicates.length > 0;

        let suggestedAction: 'create_new' | 'merge' | 'skip' = 'create_new';

        if (hasDuplicates) {
          // High confidence duplicate found
          if (duplicates[0].confidence > 0.9) {
            suggestedAction = 'skip';
          }
          // Medium confidence - suggest merge
          else if (duplicates[0].confidence > 0.7) {
            suggestedAction = 'merge';
          }
          // Low confidence - allow creation
          else {
            suggestedAction = 'create_new';
          }
        }

        return ServiceResultBuilder.success({
          hasDuplicates,
          duplicates,
          suggestedAction,
        });
      },
      createErrorContext('checkDuplicate', 'ContactDeduplicationService', {
        contact,
      }),
      'Duplicate Check'
    );
  }

  // ============================================
  // Fuzzy Matching (Always Available)
  // ============================================

  private async findDuplicatesWithFuzzyMatching(
    contact: Partial<Contact>
  ): Promise<ServiceResult<DuplicateResult[]>> {
    return withServiceErrorHandling(
      async () => {
        const allContactsResult = await this.contactCore.getAll();
        if (!allContactsResult.success || !allContactsResult.data) {
          return ServiceResultBuilder.error('Failed to retrieve contacts');
        }

        const duplicates: DuplicateResult[] = [];
        const contacts = allContactsResult.data;

        for (const existingContact of contacts) {
          // Skip if comparing with self
          if (contact.id && existingContact.id === contact.id) {
            continue;
          }

          const matchResult = this.calculateFuzzyMatch(
            contact,
            existingContact
          );
          if (matchResult.confidence > 0.5) {
            duplicates.push({
              contact: existingContact,
              confidence: matchResult.confidence,
              matchType: 'fuzzy',
              matchedFields: matchResult.matchedFields,
            });
          }
        }

        // Sort by confidence descending
        duplicates.sort((a, b) => b.confidence - a.confidence);

        // Return top 10 matches
        return ServiceResultBuilder.success(duplicates.slice(0, 10));
      },
      createErrorContext(
        'findDuplicatesWithFuzzyMatching',
        'ContactDeduplicationService',
        { contact }
      ),
      'Fuzzy Matching'
    );
  }

  private calculateFuzzyMatch(
    contact1: Partial<Contact>,
    contact2: Contact
  ): {
    confidence: number;
    matchedFields: string[];
  } {
    let score = 0;
    const matchedFields: string[] = [];
    let totalWeight = 0;

    // Exact email match (high weight)
    if (contact1.email && contact2.email) {
      totalWeight += 3;
      if (contact1.email.toLowerCase() === contact2.email.toLowerCase()) {
        score += 3;
        matchedFields.push('email');
      }
    }

    // Phone match (high weight)
    if (contact1.phone && contact2.phone) {
      totalWeight += 2.5;
      const phone1 = this.normalizePhone(contact1.phone);
      const phone2 = this.normalizePhone(contact2.phone);
      if (phone1 === phone2) {
        score += 2.5;
        matchedFields.push('phone');
      }
    }

    // Name similarity (medium weight)
    if (contact1.first_name && contact2.first_name) {
      totalWeight += 1.5;
      const similarity = this.calculateStringSimilarity(
        contact1.first_name.toLowerCase(),
        contact2.first_name.toLowerCase()
      );
      if (similarity > 0.8) {
        score += 1.5 * similarity;
        matchedFields.push('first_name');
      }
    }

    if (contact1.last_name && contact2.last_name) {
      totalWeight += 1.5;
      const similarity = this.calculateStringSimilarity(
        contact1.last_name.toLowerCase(),
        contact2.last_name.toLowerCase()
      );
      if (similarity > 0.8) {
        score += 1.5 * similarity;
        matchedFields.push('last_name');
      }
    }

    // Company match (medium weight)
    if (contact1.company && contact2.company) {
      totalWeight += 1;
      const similarity = this.calculateStringSimilarity(
        contact1.company.toLowerCase(),
        contact2.company.toLowerCase()
      );
      if (similarity > 0.7) {
        score += similarity;
        matchedFields.push('company');
      }
    }

    // LinkedIn URL match (high weight if exact)
    if (contact1.linkedin_url && contact2.linkedin_url) {
      totalWeight += 2;
      if (contact1.linkedin_url === contact2.linkedin_url) {
        score += 2;
        matchedFields.push('linkedin_url');
      }
    }

    const confidence = totalWeight > 0 ? score / totalWeight : 0;
    return { confidence, matchedFields };
  }

  private normalizePhone(phone: string): string {
    return phone.replace(/\D/g, '');
  }

  private calculateStringSimilarity(str1: string, str2: string): number {
    // Levenshtein distance-based similarity
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) {
      return 1.0;
    }

    const distance = this.levenshteinDistance(longer, shorter);
    return (longer.length - distance) / longer.length;
  }

  private levenshteinDistance(str1: string, str2: string): number {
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

  // ============================================
  // Vector-Based Deduplication (Optional)
  // ============================================

  private async findDuplicatesWithVectors(
    contact: Partial<Contact>
  ): Promise<ServiceResult<DuplicateResult[]>> {
    if (
      !this.hasVectorSupport ||
      !this.embeddingsService ||
      !this.vectorStore
    ) {
      // Fallback to fuzzy matching
      return this.findDuplicatesWithFuzzyMatching(contact);
    }

    return withServiceErrorHandling(
      async () => {
        // Generate embedding for the contact
        const contactText = this.generateContactText(contact);
        const embeddingResult =
          await this.embeddingsService!.generateEmbedding(contactText);

        if (!embeddingResult.success || !embeddingResult.data) {
          // Fallback to fuzzy matching
          logger.warn(
            'Failed to generate embedding, falling back to fuzzy matching'
          );
          return this.findDuplicatesWithFuzzyMatching(contact);
        }

        // Search for similar vectors
        const searchResult = await this.vectorStore!.searchSimilar(
          embeddingResult.data,
          10,
          0.5
        );

        if (!searchResult.success || !searchResult.data) {
          // Fallback to fuzzy matching
          return this.findDuplicatesWithFuzzyMatching(contact);
        }

        const duplicates: DuplicateResult[] = [];

        for (const match of searchResult.data) {
          if (match.metadata?.contactId) {
            const contactResult = await this.contactCore.getById(
              match.metadata.contactId
            );
            if (contactResult.success && contactResult.data) {
              duplicates.push({
                contact: contactResult.data,
                confidence: match.score,
                matchType: 'vector',
                matchedFields: ['embedding'],
              });
            }
          }
        }

        // Also include fuzzy matches for comprehensive results
        const fuzzyResult = await this.findDuplicatesWithFuzzyMatching(contact);
        if (fuzzyResult.success && fuzzyResult.data) {
          // Merge results, avoiding duplicates
          const existingIds = new Set(duplicates.map((d) => d.contact.id));
          for (const fuzzyMatch of fuzzyResult.data) {
            if (!existingIds.has(fuzzyMatch.contact.id)) {
              duplicates.push(fuzzyMatch);
            }
          }
        }

        // Sort by confidence
        duplicates.sort((a, b) => b.confidence - a.confidence);

        return ServiceResultBuilder.success(duplicates.slice(0, 10));
      },
      createErrorContext(
        'findDuplicatesWithVectors',
        'ContactDeduplicationService',
        { contact }
      ),
      'Vector Deduplication'
    );
  }

  private generateContactText(contact: Partial<Contact>): string {
    const parts = [
      contact.first_name,
      contact.last_name,
      contact.email,
      contact.phone,
      contact.company,
      contact.job_title,
      contact.city,
      contact.state,
      contact.country,
    ].filter(Boolean);

    return parts.join(' ');
  }

  // ============================================
  // Merge Operations
  // ============================================

  /**
   * Merge two contacts
   */
  async mergeContacts(
    primaryId: string,
    duplicateId: string,
    options: MergeOptions = { strategy: 'primary_wins' }
  ): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Retrieve both contacts
        const primaryResult = await this.contactCore.getById(primaryId);
        const duplicateResult = await this.contactCore.getById(duplicateId);

        if (!primaryResult.success || !primaryResult.data) {
          return ServiceResultBuilder.error('Primary contact not found');
        }

        if (!duplicateResult.success || !duplicateResult.data) {
          return ServiceResultBuilder.error('Duplicate contact not found');
        }

        const primary = primaryResult.data;
        const duplicate = duplicateResult.data;

        // Perform merge based on strategy
        const mergedData = this.performMerge(primary, duplicate, options);

        // Update primary contact
        const updateResult = await this.contactCore.update(
          primaryId,
          mergedData
        );
        if (!updateResult.success || !updateResult.data) {
          return ServiceResultBuilder.error(
            'Failed to update primary contact during merge'
          );
        }

        // Delete duplicate contact
        await this.contactCore.delete(duplicateId);

        logger.info('Contacts merged successfully', { primaryId, duplicateId });
        return ServiceResultBuilder.success(updateResult.data);
      },
      createErrorContext('mergeContacts', 'ContactDeduplicationService', {
        primaryId,
        duplicateId,
        options,
      }),
      'Contact Merge'
    );
  }

  private performMerge(
    primary: Contact,
    duplicate: Contact,
    options: MergeOptions
  ): Partial<Contact> {
    const merged: Partial<Contact> = {};

    // Define fields to merge
    const fields: (keyof Contact)[] = [
      'first_name',
      'last_name',
      'email',
      'phone',
      'company',
      'job_title',
      'notes',
      'linkedin_url',
      'twitter_handle',
      'address',
      'city',
      'state',
      'country',
      'postal_code',
      'birthday',
      'avatar_url',
      'company_id',
      'lead_score',
      'lifecycle_stage',
      'source',
    ];

    for (const field of fields) {
      const primaryValue = primary[field];
      const duplicateValue = duplicate[field];

      // If only one has a value, use it
      if (primaryValue && !duplicateValue) {
        merged[field] = primaryValue;
      } else if (!primaryValue && duplicateValue) {
        merged[field] = duplicateValue;
      } else if (primaryValue && duplicateValue) {
        // Both have values, apply strategy
        switch (options.strategy) {
          case 'primary_wins':
            merged[field] = primaryValue;
            break;
          case 'duplicate_wins':
            merged[field] = duplicateValue;
            break;
          case 'newest_wins':
            const primaryDate = new Date(primary.updated_at);
            const duplicateDate = new Date(duplicate.updated_at);
            merged[field] =
              primaryDate > duplicateDate ? primaryValue : duplicateValue;
            break;
          case 'manual':
            // Check for manual resolution
            const resolution = options.conflictResolutions?.find(
              (r) => r.field === field
            );
            if (resolution) {
              if (resolution.resolution === 'use_primary') {
                merged[field] = primaryValue;
              } else if (resolution.resolution === 'use_duplicate') {
                merged[field] = duplicateValue;
              } else if (
                resolution.resolution === 'combine' &&
                field === 'notes'
              ) {
                // Special handling for notes - combine them
                merged[field] = `${primaryValue}\n\n${duplicateValue}`;
              } else {
                merged[field] = primaryValue;
              }
            } else {
              merged[field] = primaryValue; // Default to primary
            }
            break;
        }
      }
    }

    // Merge tags (combine unique)
    if (primary.tags || duplicate.tags) {
      const allTags = new Set<string>();
      if (primary.tags) {
        primary.tags.forEach((tag) => allTags.add(tag.trim()));
      }
      if (duplicate.tags) {
        duplicate.tags.forEach((tag) => allTags.add(tag.trim()));
      }
      merged.tags = Array.from(allTags);
    }

    // Merge metadata (deep merge)
    merged.metadata = { ...primary.metadata, ...duplicate.metadata };

    return merged;
  }

  /**
   * Bulk merge multiple duplicates
   */
  async bulkMerge(
    mergeGroups: Array<{ primaryId: string; duplicateIds: string[] }>,
    options: MergeOptions = { strategy: 'primary_wins' }
  ): Promise<ServiceResult<Contact[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const mergedContacts: Contact[] = [];

        for (const group of mergeGroups) {
          // Merge all duplicates into primary one by one
          for (const duplicateId of group.duplicateIds) {
            const result = await this.mergeContacts(
              group.primaryId,
              duplicateId,
              options
            );
            if (!result.success) {
              logger.error('Failed to merge contact', {
                primaryId: group.primaryId,
                duplicateId,
                error: result.error,
              });
            }
          }

          // Get the final merged contact
          const finalResult = await this.contactCore.getById(group.primaryId);
          if (finalResult.success && finalResult.data) {
            mergedContacts.push(finalResult.data);
          }
        }

        return ServiceResultBuilder.success(mergedContacts);
      },
      createErrorContext('bulkMerge', 'ContactDeduplicationService', {
        mergeGroups,
        options,
      }),
      'Bulk Merge'
    );
  }

  // ============================================
  // Strategy Selection
  // ============================================

  private async getDuplicationStrategy(): Promise<'fuzzy' | 'vector'> {
    if (!this.hasVectorSupport) {
      return 'fuzzy';
    }

    // Check if vector store is populated
    if (this.vectorStore) {
      const statsResult = await this.vectorStore.getStats();
      if (
        statsResult.success &&
        statsResult.data &&
        statsResult.data.totalVectors > 100
      ) {
        return 'vector';
      }
    }

    return 'fuzzy';
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactDeduplicationService shut down');
  }
}
