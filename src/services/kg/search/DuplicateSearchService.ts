// SPDX-License-Identifier: EUPL-1.2

/* eslint-disable sonarjs/cognitive-complexity -- Complex duplicate detection algorithms inherently have higher cognitive complexity */
/* eslint-disable complexity -- Duplicate detection requires multiple conditional branches for different entity types */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity, EntityType } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import type { RequestContext } from '../../../types/RequestContext';
import type { TransformersService } from '../TransformersService';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
import type { OpikService } from '../integrations/OpikService';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService, structuredLogger } from '../../../utils/logging';
import { StringSimilarityHelper, EntityQueryHelper } from './helpers';
import { RelationRepository } from '../../../repositories/RelationRepository';
import { isContact } from '../entityType';
import {
  calculateContactSimilarity,
  calculateSimilarity,
  createSearchTextFromProperties,
  identifyMatchingFields,
} from './duplicateSearch/scoring';
import { RowTransformers } from './helpers/RowTransformers';

export type {
  DuplicateSearchOptions,
  SearchResult,
} from './duplicateSearch/types';
import type {
  DuplicateSearchOptions,
  SearchResult,
} from './duplicateSearch/types';

/**
 * DuplicateSearchService
 * Handles duplicate detection using fuzzy matching and vector similarity
 *
 * Pure scoring / similarity / row-mapping helpers live in
 * ./duplicateSearch/scoring; the public option and result types live in
 * ./duplicateSearch/types and are re-exported from this module so existing
 * importers stay untouched.
 *
 * @deprecated Use DeduplicationService instead. Owner: Epic A3.1.
 * Exit condition: all callers migrated.
 */
export class DuplicateSearchService extends BaseService {
  private readonly transformersService?: TransformersService;
  private readonly vectorRepository?: IVectorRepository;
  private readonly opikService?: OpikService;
  private readonly similarityHelper: StringSimilarityHelper;
  private readonly queryHelper: EntityQueryHelper;
  private readonly relationRepository: RelationRepository;

  constructor(
    db: IDatabaseAccess,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository,
    opikService?: OpikService
  ) {
    super('DuplicateSearchService', db as any);
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
    this.opikService = opikService;
    this.similarityHelper = new StringSimilarityHelper();
    this.queryHelper = new EntityQueryHelper();
    this.relationRepository = new RelationRepository(db);
  }

  /**
   * Find potential duplicate entities using fuzzy matching and vector similarity
   */
  async findDuplicates(
    options: DuplicateSearchOptions,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('findDuplicates');

    // Log duplicate detection start
    logService.debug('Finding duplicate entities', reqContext, {
      service: 'DuplicateSearchService',
      operation: 'findDuplicates',
      metadata: {
        entityType: options.entity_type,
        threshold: options.similarity_threshold || 0.7,
      },
    });

    const perfStartTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        const {
          entity_type,
          properties,
          similarity_threshold = 0.954,
          max_results = 10,
        } = options;

        // Start Opik trace for duplicate detection
        const traceId = await this.opikService?.startTrace(
          'duplicate_detection',
          {
            entity_type,
            similarity_threshold,
            max_results,
            has_vector_service: !!this.vectorRepository,
          }
        );

        const startTime = Date.now();

        try {
          // Try vector-based duplicate detection first if available
          if (this.transformersService && this.vectorRepository) {
            const spanId = await this.opikService?.startSpan(
              traceId!,
              'vector_search'
            );

            const vectorDuplicates = await this.findVectorDuplicates(
              entity_type,
              properties,
              similarity_threshold,
              max_results
            );

            await this.opikService?.endSpan(spanId!);

            if (vectorDuplicates.length > 0) {
              const duration = Date.now() - startTime;
              await this.opikService?.trackSearchOperation(
                'duplicate_detection_vector',
                { entity_type, properties },
                vectorDuplicates.length,
                duration
              );
              await this.opikService?.endTrace(traceId!, {
                method: 'vector',
                result_count: vectorDuplicates.length,
              });
              return vectorDuplicates;
            }
          }

          // For Contact entities, use specialized duplicate detection
          if (entity_type === 'Contact') {
            const spanId = await this.opikService?.startSpan(
              traceId!,
              'fuzzy_matching_contact'
            );

            const contactResults = await this.findDuplicateContacts(
              properties,
              similarity_threshold,
              max_results
            );

            await this.opikService?.endSpan(spanId!);

            const duration = Date.now() - startTime;
            await this.opikService?.trackSearchOperation(
              'duplicate_detection_fuzzy_contact',
              { entity_type, properties },
              contactResults.length,
              duration
            );
            await this.opikService?.endTrace(traceId!, {
              method: 'fuzzy_contact',
              result_count: contactResults.length,
            });

            const perfDuration = performance.now() - perfStartTime;

            // Track duplicate detection
            trackSearchOperation(
              'duplicate',
              contactResults.length,
              perfDuration
            );

            // Log with appropriate level based on results
            const logLevel =
              contactResults.length > 0 ? logService.warn : logService.debug;
            logLevel('Duplicate detection completed', reqContext, {
              service: 'DuplicateSearchService',
              operation: 'findDuplicates',
              performance: { duration: perfDuration },
              metadata: {
                entityType: entity_type,
                duplicatesFound: contactResults.length,
                requiresReview: contactResults.length > 0,
              },
            });

            return contactResults;
          }

          // For other entities, return empty result (could implement generic fuzzy matching)
          const perfDuration = performance.now() - perfStartTime;
          logService.debug(
            'No duplicates found for non-Contact entity type',
            reqContext,
            {
              service: 'DuplicateSearchService',
              operation: 'findDuplicates',
              performance: { duration: perfDuration },
              metadata: {
                entityType: entity_type,
              },
            }
          );

          return [];
        } catch (error) {
          // End trace with error
          await this.opikService?.endTrace(
            traceId!,
            undefined,
            (error as Error).message
          );

          structuredLogger.error('Duplicate detection failed', reqContext, {
            error: error as Error,
            service: 'DuplicateSearchService',
            operation: 'findDuplicates',
            context: {
              entityType: entity_type,
            },
          });

          throw error;
        }
      },
      'findDuplicates',
      reqContext
    );
  }

  /**
   * Find duplicates using vector similarity
   */
  async findVectorDuplicates(
    entityType: EntityType,
    properties: Record<string, any>,
    threshold = 0.954,
    maxResults = 10
  ): Promise<SearchResult[]> {
    // Check if required services are available
    if (!this.transformersService || !this.vectorRepository) {
      logger.warn('Vector duplicate detection dependencies not available');
      return [];
    }

    try {
      // 1. Create searchable text from entity properties
      const searchText = createSearchTextFromProperties(entityType, properties);

      if (!searchText) {
        logger.warn('Could not create search text for duplicate detection', {
          entityType,
          properties,
        });
        return [];
      }

      // 2. Generate embedding for the entity
      const embeddingResult =
        await this.transformersService.generateEmbedding(searchText);

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding for duplicate detection', {
          entityType,
        });
        return [];
      }

      const queryEmbedding = embeddingResult.data.embedding;

      // 3. Search for similar entities using VectorRepository
      // Convert cosine similarity threshold to cosine distance threshold.
      // similarity = 1 − distance/2  →  distance = 2*(1 − similarity)
      const distanceThreshold = threshold > 0 ? 2 * (1 - threshold) : undefined;

      const vectorResults = await this.vectorRepository.searchSimilar(
        queryEmbedding,
        {
          limit: maxResults * 2, // Get more results to filter by type
          distanceThreshold,
          entityType, // Filter by entity type
        }
      );

      // 4. Hydrate entities and build SearchResult objects. Batch-fetch
      //    all candidate entities in a single query instead of one
      //    getEntityById per vector hit (N+1).
      const results: SearchResult[] = [];
      const entitiesById = await this.getEntitiesByIds(
        vectorResults.map((vectorResult) => vectorResult.id)
      );

      for (const vectorResult of vectorResults) {
        const entity = entitiesById.get(vectorResult.id);

        if (!entity) {
          continue;
        }

        // Ensure entity type matches
        if (entity.type !== entityType) {
          continue;
        }

        // Check if similarity meets threshold
        const similarity = vectorResult.similarity ?? 0;
        if (similarity >= threshold) {
          // Identify which fields match
          const matchingFields = identifyMatchingFields(
            properties,
            entity.properties || {}
          );

          results.push({
            entity,
            similarity,
            score: similarity * 100,
            highlights: matchingFields,
          });
        }
      }

      logger.info('Vector duplicate detection completed', {
        entityType,
        resultCount: results.length,
        avgSimilarity:
          results.length > 0
            ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) /
              results.length
            : 0,
      });

      // Sort by similarity descending and return top results
      return results
        .sort((a, b) => (b.similarity || 0) - (a.similarity || 0))
        .slice(0, maxResults);
    } catch (error) {
      logger.error('Vector duplicate detection failed', error as Error);
      return [];
    }
  }

  /**
   * Specialized contact duplicate detection
   */
  async findDuplicateContacts(
    contactData: Record<string, any>,
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    const duplicates: SearchResult[] = [];

    // Search by exact email match - handle both singular and array formats
    // Array format: emails: [{ address: 'john@example.com', is_primary: true }]
    // Singular format: email: 'john@example.com'
    const emailsToSearch: string[] = [];
    if (contactData.emails && Array.isArray(contactData.emails)) {
      // Extract email addresses from array of objects
      emailsToSearch.push(
        ...contactData.emails.map((e: any) => e.address).filter(Boolean)
      );
    } else if (contactData.email) {
      emailsToSearch.push(contactData.email);
    }

    // Collect candidate contact ids from has_email relations across all
    // matched Email entities, then hydrate them in a single batched query
    // instead of one getEntityById per relation (N+1). The previous
    // per-iteration debug logging echoed raw email addresses into the
    // logs — dropped here as a privacy bonus.
    const emailContactIds: string[] = [];
    for (const email of emailsToSearch) {
      const emailEntities = await this.findByEmail(email);
      for (const emailEntity of emailEntities) {
        const relations = this.relationRepository.queryRelations({
          to_entity_id: emailEntity.id,
          relation_type: 'has_email',
        });
        for (const relation of relations) {
          emailContactIds.push(relation.from_entity_id);
        }
      }
    }

    const emailContacts = await this.getEntitiesByIds(emailContactIds);
    for (const contactEntity of emailContacts.values()) {
      if (
        isContact(contactEntity) &&
        !duplicates.find((d) => d.entity.id === contactEntity.id)
      ) {
        duplicates.push({
          entity: contactEntity,
          similarity: 1.0,
          highlights: ['email'],
        });
      }
    }

    // Search by exact phone match - handle both singular and array formats
    // Array format: phones: [{ number: '+44 20 7946 0958', is_primary: true }]
    // Singular format: phone: '+44 20 7946 0958'
    const phonesToSearch: string[] = [];
    if (contactData.phones && Array.isArray(contactData.phones)) {
      // Extract phone numbers from array of objects
      phonesToSearch.push(
        ...contactData.phones.map((p: any) => p.number).filter(Boolean)
      );
    } else if (contactData.phone) {
      phonesToSearch.push(contactData.phone);
    }

    // Same batched pattern for has_phone relations. The dedup check
    // against `duplicates` still prevents re-adding a contact already
    // matched by email above.
    const phoneContactIds: string[] = [];
    for (const phone of phonesToSearch) {
      const phoneEntities = await this.findByPhone(phone);
      for (const phoneEntity of phoneEntities) {
        const relations = this.relationRepository.queryRelations({
          to_entity_id: phoneEntity.id,
          relation_type: 'has_phone',
        });
        for (const relation of relations) {
          phoneContactIds.push(relation.from_entity_id);
        }
      }
    }

    const phoneContacts = await this.getEntitiesByIds(phoneContactIds);
    for (const contactEntity of phoneContacts.values()) {
      if (
        isContact(contactEntity) &&
        !duplicates.find((d) => d.entity.id === contactEntity.id)
      ) {
        duplicates.push({
          entity: contactEntity,
          similarity: 1.0,
          highlights: ['phone'],
        });
      }
    }

    // Search by name similarity if we have names
    if (contactData.first_name && contactData.last_name) {
      const nameQuery = `${contactData.first_name} ${contactData.last_name}`;
      const nameMatches = await this.searchByName(nameQuery, 'Contact');

      for (const match of nameMatches) {
        // Skip if already found by email/phone
        if (duplicates.find((d) => d.entity.id === match.id)) {
          continue;
        }

        const similarity = calculateContactSimilarity(
          contactData,
          match.properties || {},
          this.stringSimilarity.bind(this)
        );
        if (similarity >= threshold) {
          duplicates.push({
            entity: match,
            similarity,
            highlights: ['name'],
          });
        }
      }
    }

    // Sort by similarity and return top results
    return duplicates
      .sort((a, b) => (b.similarity || 0) - (a.similarity || 0))
      .slice(0, maxResults);
  }

  /**
   * Calculate similarity between two objects. Retained for API parity;
   * delegates to the pure scoring helper.
   */
  private calculateSimilarity(
    obj1: Record<string, any>,
    obj2: Record<string, any>
  ): number {
    return calculateSimilarity(obj1, obj2, this.stringSimilarity.bind(this));
  }

  /**
   * Helper methods for finding entities by specific properties
   */
  private async findByEmail(email: string): Promise<Entity[]> {
    return this.queryHelper.findByEmail(
      this.db as IDatabaseAccess,
      email,
      RowTransformers.rowToEntity
    );
  }

  private async findByPhone(phone: string): Promise<Entity[]> {
    return this.queryHelper.findByPhone(
      this.db as IDatabaseAccess,
      phone,
      RowTransformers.rowToEntity
    );
  }

  private async searchByName(
    name: string,
    entityType: EntityType
  ): Promise<Entity[]> {
    return this.queryHelper.searchByName(
      this.db as IDatabaseAccess,
      name,
      entityType,
      RowTransformers.rowToEntity
    );
  }

  /**
   * Batch-hydrate entities by ID in a single query (avoids N+1
   * per-id round trips). Returns a Map keyed by entity id.
   */
  private async getEntitiesByIds(
    entityIds: string[]
  ): Promise<Map<string, Entity>> {
    return this.queryHelper.getEntitiesByIds(
      this.db as IDatabaseAccess,
      entityIds,
      RowTransformers.rowToEntity
    );
  }

  /**
   * String similarity using Levenshtein distance
   */
  private stringSimilarity(str1: string, str2: string): number {
    return this.similarityHelper.stringSimilarity(str1, str2);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }
}
