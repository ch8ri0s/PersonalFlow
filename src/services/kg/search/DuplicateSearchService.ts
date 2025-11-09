/* eslint-disable max-lines-per-function -- Duplicate detection requires extensive comparison logic */
/* eslint-disable sonarjs/cognitive-complexity -- Complex duplicate detection algorithms inherently have higher cognitive complexity */
/* eslint-disable complexity -- Duplicate detection requires multiple conditional branches for different entity types */
/* eslint-disable max-nested-callbacks -- Standard deduplication pattern with filter+findIndex */
/* global performance */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity, EntityType } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import type { RequestContext } from '../../../types/RequestContext';
import type { TransformersService } from '../TransformersService';
import type { IVectorRepository } from '../../../repositories/interfaces/IVectorRepository';
import type { OpikService } from '../integrations/OpikService';
import { trackSearchOperation } from '../../../utils/metrics';
import { logService, structuredLogger } from '../../../utils/logging';

export interface DuplicateSearchOptions {
  entity_type: EntityType;
  properties: Record<string, any>;
  similarity_threshold?: number;
  max_results?: number;
}

export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: any[];
  highlights?: string[];
}

/**
 * DuplicateSearchService
 * Handles duplicate detection using fuzzy matching and vector similarity
 */
export class DuplicateSearchService extends BaseService {
  private transformersService?: TransformersService;
  private vectorRepository?: IVectorRepository;
  private opikService?: OpikService;

  constructor(
    db: DatabaseService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository,
    opikService?: OpikService
  ) {
    super('DuplicateSearchService', db);
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
    this.opikService = opikService;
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
          similarity_threshold = 0.7,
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
            trackSearchOperation('duplicate', contactResults.length, perfDuration);

            // Log with appropriate level based on results
            const logLevel = contactResults.length > 0 ? logService.warn : logService.debug;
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
          logService.debug('No duplicates found for non-Contact entity type', reqContext, {
            service: 'DuplicateSearchService',
            operation: 'findDuplicates',
            performance: { duration: perfDuration },
            metadata: {
              entityType: entity_type,
            },
          });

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
    threshold: number,
    maxResults: number
  ): Promise<SearchResult[]> {
    // Check if required services are available
    if (!this.transformersService || !this.vectorRepository) {
      logger.warn('Vector duplicate detection dependencies not available');
      return [];
    }

    try {
      // 1. Create searchable text from entity properties
      const searchText = this.createSearchTextFromProperties(entityType, properties);

      if (!searchText) {
        logger.warn('Could not create search text for duplicate detection', { entityType, properties });
        return [];
      }

      // 2. Generate embedding for the entity
      const embeddingResult = await this.transformersService.generateEmbedding(searchText);

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding for duplicate detection', { entityType });
        return [];
      }

      const queryEmbedding = embeddingResult.data.embedding;

      // 3. Search for similar entities using VectorRepository
      // Convert similarity threshold to distance threshold
      // similarity = 1 / (1 + distance)
      // distance = (1 / similarity) - 1
      const distanceThreshold = threshold > 0 ? (1 / threshold) - 1 : undefined;

      const vectorResults = await this.vectorRepository.searchSimilar(queryEmbedding, {
        limit: maxResults * 2, // Get more results to filter by type
        distanceThreshold,
        entityType, // Filter by entity type
      });

      // 4. Hydrate entities and build SearchResult objects
      const results: SearchResult[] = [];

      for (const vectorResult of vectorResults) {
        const entity = await this.getEntityById(vectorResult.id);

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
          const matchingFields = this.identifyMatchingFields(properties, entity.properties);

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
        avgSimilarity: results.length > 0
          ? results.reduce((sum, r) => sum + (r.similarity || 0), 0) / results.length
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
      emailsToSearch.push(...contactData.emails.map((e: any) => e.address).filter(Boolean));
    } else if (contactData.email) {
      emailsToSearch.push(contactData.email);
    }

    for (const email of emailsToSearch) {
      logger.debug('[findDuplicateContacts] Searching for email:', { email });
      const emailEntities = await this.findByEmail(email);
      logger.debug('[findDuplicateContacts] Found email entities:', { count: emailEntities.length });

      for (const emailEntity of emailEntities) {
        logger.debug('[findDuplicateContacts] Email entity:', { id: emailEntity.id, type: emailEntity.type });

        // Email entities found - now find the Contact entities that have these emails
        // Search for has_email relations pointing to this Email entity
        const relationSql = `
          SELECT * FROM relations
          WHERE to_entity_id = ?
            AND relation_type = 'has_email'
            AND is_current = 1
        `;
        const relations = this.db.db.prepare(relationSql).all(emailEntity.id) as any[];
        logger.debug('[findDuplicateContacts] Found has_email relations:', { count: relations.length });

        // For each relation, get the Contact entity
        for (const relation of relations) {
          logger.debug('[findDuplicateContacts] Relation from_entity_id:', { from_entity_id: relation.from_entity_id });
          const contactEntity = await this.getEntityById(relation.from_entity_id);
          logger.debug('[findDuplicateContacts] Contact entity:', { entity: contactEntity ? { id: contactEntity.id, type: contactEntity.type } : 'null' });

          if (contactEntity && contactEntity.type === 'Contact' && !duplicates.find((d) => d.entity.id === contactEntity.id)) {
            logger.debug('[findDuplicateContacts] Adding contact as duplicate');
            duplicates.push({
              entity: contactEntity,
              similarity: 1.0,
              highlights: ['email'],
            });
          }
        }
      }
    }

    // Search by exact phone match - handle both singular and array formats
    // Array format: phones: [{ number: '+44 20 7946 0958', is_primary: true }]
    // Singular format: phone: '+44 20 7946 0958'
    const phonesToSearch: string[] = [];
    if (contactData.phones && Array.isArray(contactData.phones)) {
      // Extract phone numbers from array of objects
      phonesToSearch.push(...contactData.phones.map((p: any) => p.number).filter(Boolean));
    } else if (contactData.phone) {
      phonesToSearch.push(contactData.phone);
    }

    for (const phone of phonesToSearch) {
      const phoneEntities = await this.findByPhone(phone);

      for (const phoneEntity of phoneEntities) {
        // Phone entities found - now find the Contact entities that have these phones
        // Search for has_phone relations pointing to this Phone entity
        const relationSql = `
          SELECT * FROM relations
          WHERE to_entity_id = ?
            AND relation_type = 'has_phone'
            AND is_current = 1
        `;
        const relations = this.db.db.prepare(relationSql).all(phoneEntity.id) as any[];

        // For each relation, get the Contact entity
        for (const relation of relations) {
          const contactEntity = await this.getEntityById(relation.from_entity_id);
          if (contactEntity && contactEntity.type === 'Contact' && !duplicates.find((d) => d.entity.id === contactEntity.id)) {
            duplicates.push({
              entity: contactEntity,
              similarity: 1.0,
              highlights: ['phone'],
            });
          }
        }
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

        const similarity = this.calculateContactSimilarity(
          contactData,
          match.properties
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
   * Create searchable text from entity properties for embedding generation
   */
  private createSearchTextFromProperties(entityType: EntityType, properties: Record<string, any>): string {
    // Build text representation based on entity type
    const parts: string[] = [];

    if (entityType === 'Contact') {
      if (properties.first_name) parts.push(properties.first_name);
      if (properties.last_name) parts.push(properties.last_name);
      if (properties.job_title) parts.push(properties.job_title);
      if (properties.company) parts.push(properties.company);
      if (properties.bio) parts.push(properties.bio);
    } else if (entityType === 'Company') {
      if (properties.name) parts.push(properties.name);
      if (properties.description) parts.push(properties.description);
      if (properties.industry) parts.push(properties.industry);
      if (properties.location) parts.push(properties.location);
    } else {
      // Generic approach for other entity types
      if (properties.name) parts.push(properties.name);
      Object.values(properties).forEach((value) => {
        if (typeof value === 'string' && value.length > 0 && value.length < 200) {
          parts.push(value);
        }
      });
    }

    return parts.join(' ').trim();
  }

  /**
   * Identify which fields match between two entities
   */
  private identifyMatchingFields(
    props1: Record<string, any>,
    props2: Record<string, any>
  ): string[] {
    const matches: string[] = [];

    for (const key of Object.keys(props1)) {
      if (props2[key] && props1[key] === props2[key]) {
        matches.push(key);
      }
    }

    return matches;
  }

  /**
   * Helper methods for finding entities by specific properties
   */
  private async findByEmail(email: string): Promise<Entity[]> {
    // Search ONLY Email entities (arrays-only structure)
    const sql = `
      SELECT * FROM entities
      WHERE type = 'Email'
        AND json_extract(properties, '$.address') = ?
        AND is_current = 1
    `;
    const rows = this.db.db.prepare(sql).all(email) as any[];
    return rows.map(this.rowToEntity);
  }

  private async findByPhone(phone: string): Promise<Entity[]> {
    // Normalize phone number for search (remove formatting)
    const normalizedPhone = phone.replace(/\D/g, '');

    const sql = `
      SELECT * FROM entities
      WHERE type = 'Phone'
        AND (json_extract(properties, '$.number') = ?
          OR json_extract(properties, '$.number') = ?)
        AND is_current = 1
    `;
    const rows = this.db.db.prepare(sql).all(phone, normalizedPhone) as any[];
    return rows.map(this.rowToEntity);
  }

  private async searchByName(name: string, entityType: EntityType): Promise<Entity[]> {
    const sql = `
      SELECT * FROM entities
      WHERE type = ?
        AND name LIKE ?
        AND is_current = 1
      ORDER BY created_at DESC
      LIMIT 100
    `;
    const rows = this.db.db.prepare(sql).all(entityType, `%${name}%`) as any[];
    return rows.map(this.rowToEntity);
  }

  /**
   * Helper to get entity by ID
   */
  private async getEntityById(entityId: string): Promise<Entity | null> {
    const stmt = this.db.db.prepare(`
      SELECT * FROM entities WHERE id = ? AND is_current = 1
    `);
    const row = stmt.get(entityId) as any;
    return row ? this.rowToEntity(row) : null;
  }

  /**
   * Calculate similarity between two objects
   */
  private calculateSimilarity(
    obj1: Record<string, any>,
    obj2: Record<string, any>
  ): number {
    const keys1 = new Set(Object.keys(obj1));
    const keys2 = new Set(Object.keys(obj2));
    const allKeys = new Set([...keys1, ...keys2]);

    let matches = 0;
    let total = 0;

    for (const key of allKeys) {
      total++;
      const val1 = obj1[key];
      const val2 = obj2[key];

      if (val1 && val2) {
        if (typeof val1 === 'string' && typeof val2 === 'string') {
          const similarity = this.stringSimilarity(
            val1.toLowerCase(),
            val2.toLowerCase()
          );
          matches += similarity;
        } else if (val1 === val2) {
          matches += 1;
        }
      }
    }

    return total > 0 ? matches / total : 0;
  }

  /**
   * Calculate contact-specific similarity
   */
  private calculateContactSimilarity(
    contact1: Record<string, any>,
    contact2: Record<string, any>
  ): number {
    let score = 0;
    let factors = 0;

    // Name similarity (high weight)
    if (contact1.first_name && contact2.first_name) {
      score +=
        this.stringSimilarity(
          contact1.first_name.toLowerCase(),
          contact2.first_name.toLowerCase()
        ) * 0.4;
      factors += 0.4;
    }

    if (contact1.last_name && contact2.last_name) {
      score +=
        this.stringSimilarity(
          contact1.last_name.toLowerCase(),
          contact2.last_name.toLowerCase()
        ) * 0.4;
      factors += 0.4;
    }

    // Email similarity (exact match)
    if (contact1.email && contact2.email) {
      score +=
        (contact1.email.toLowerCase() === contact2.email.toLowerCase()
          ? 1
          : 0) * 0.3;
      factors += 0.3;
    }

    // Company similarity
    if (contact1.company && contact2.company) {
      score +=
        this.stringSimilarity(
          contact1.company.toLowerCase(),
          contact2.company.toLowerCase()
        ) * 0.2;
      factors += 0.2;
    }

    return factors > 0 ? score / factors : 0;
  }

  /**
   * String similarity using Levenshtein distance
   */
  private stringSimilarity(str1: string, str2: string): number {
    // Simple Levenshtein distance-based similarity
    const maxLength = Math.max(str1.length, str2.length);
    if (maxLength === 0) return 1;

    const distance = this.levenshteinDistance(str1, str2);
    return (maxLength - distance) / maxLength;
  }

  /**
   * Calculate Levenshtein distance between two strings
   */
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

  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}