/**
 * DuplicationIntelligenceService - Specialized service for duplicate detection and merging
 *
 * This service handles:
 * - Finding duplicate entities using similarity matching
 * - Advanced duplicate detection with transformers/embeddings
 * - Determining merge strategies for duplicate groups
 * - Creating merged entity suggestions
 * - Converting entities to searchable text representations
 *
 * Part of the IntelligenceService facade architecture
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import type { Entity } from '../EntityService.types';
import type { TransformersService } from '../TransformersService';
import type {
  DeduplicationOptions,
  DuplicationGroup,
} from '../IntelligenceService.types';
import { safeExecute } from '../../../utils/modernErrorHandling';

export class DuplicationIntelligenceService extends BaseService {
  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private searchService: any, // Will be injected
    private transformersService?: TransformersService // Optional transformers service
  ) {
    super('DuplicationIntelligenceService', db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize any services if needed
  }

  /**
   * Find and group duplicate entities
   */
  async findDuplicateGroups(
    options: DeduplicationOptions
  ): Promise<ServiceResult<DuplicationGroup[]>> {
    return safeExecute(
      async () => {
        const { entity_type, entities, similarity_threshold = 0.8 } = options;

        // Get entities to analyze
        const entitiesToAnalyze =
          entities ||
          (await this.entityService.getEntitiesByType(entity_type)).data ||
          [];

        // Use TransformersService for better duplicate detection if available
        if (this.transformersService && options.auto_merge) {
          return this.findDuplicatesWithTransformers(
            entitiesToAnalyze,
            similarity_threshold
          );
        }

        const groups: DuplicationGroup[] = [];
        const processed = new Set<string>();

        for (const entity of entitiesToAnalyze) {
          if (processed.has(entity.id)) continue;

          // Find similar entities using search service
          const searchResult = await this.searchService.findDuplicates(
            {
              entity_type: entity.type,
              properties: entity.properties,
              similarity_threshold,
              max_results: 10,
            },
            {
              service: this.serviceName,
              operation: 'findDuplicateGroups',
            }
          );

          const duplicates =
            searchResult.data
              ?.filter(
                (result: any) =>
                  result.entity.id !== entity.id &&
                  !processed.has(result.entity.id)
              )
              .map((result: any) => result.entity) || [];

          if (duplicates.length > 0) {
            // Mark all entities in this group as processed
            processed.add(entity.id);
            duplicates.forEach((dup: any) => processed.add(dup.id));

            // Determine merge strategy
            const mergeStrategy = this.determineMergeStrategy(
              entity,
              duplicates
            );

            groups.push({
              primary_entity: entity,
              duplicates,
              confidence: Math.min(
                ...(searchResult.data?.map((r: any) => r.similarity || 0) || [])
              ),
              merge_strategy: mergeStrategy,
              suggested_merge: this.createMergedEntity(
                entity,
                duplicates,
                mergeStrategy
              ),
            });
          }
        }

        return groups;
      },
      {
        service: this.serviceName,
        operation: 'findDuplicateGroups',
      }
    );
  }

  /**
   * Find duplicates using transformers embeddings
   */
  async findDuplicatesWithTransformers(
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]> {
    if (!this.transformersService) return [];

    const groups: DuplicationGroup[] = [];
    const processed = new Set<string>();

    // Generate embeddings for all entities
    const entityTexts = entities.map((e) => this.entityToSearchText(e));
    const embeddingResults =
      await this.transformersService.generateBatchEmbeddings(entityTexts);

    if (!embeddingResults.data) return [];

    // Build embedding map
    const embeddingMap = new Map<string, Float32Array>();
    for (let i = 0; i < entities.length; i++) {
      embeddingMap.set(entities[i].id, embeddingResults.data[i].embedding);
    }

    // Find similar entities for each
    for (const entity of entities) {
      if (processed.has(entity.id)) continue;

      const entityEmbedding = embeddingMap.get(entity.id);
      if (!entityEmbedding) continue;

      const duplicatesResult = await this.transformersService.findSimilar(
        entityEmbedding,
        10,
        threshold
      );

      if (duplicatesResult.data && duplicatesResult.data.length > 0) {
        const duplicateEntities: Entity[] = [];

        for (const dup of duplicatesResult.data) {
          if (dup.entityId === entity.id) continue;

          const dupEntity = entities.find((e) => e.id === dup.entityId);
          if (dupEntity && !processed.has(dupEntity.id)) {
            duplicateEntities.push(dupEntity);
            processed.add(dupEntity.id);
          }
        }

        if (duplicateEntities.length > 0) {
          processed.add(entity.id);

          // Use LLM for advanced deduplication analysis
          let confidence = threshold;
          if (duplicateEntities.length === 1) {
            const analysis =
              await this.transformersService.analyzeForDuplication(
                this.entityToSearchText(entity),
                this.entityToSearchText(duplicateEntities[0])
              );
            if (analysis.data) {
              confidence = analysis.data.confidence;
            }
          }

          groups.push({
            primary_entity: entity,
            duplicates: duplicateEntities,
            confidence,
            merge_strategy: this.determineMergeStrategy(
              entity,
              duplicateEntities
            ),
            suggested_merge: this.createMergedEntity(
              entity,
              duplicateEntities,
              'properties'
            ),
          });
        }
      }
    }

    return groups;
  }

  /**
   * Convert entity to searchable text
   */
  entityToSearchText(entity: Entity): string {
    const parts: string[] = [entity.name, entity.type];

    // Add key properties based on entity type
    if (entity.type === 'Contact') {
      const { first_name, last_name, email, company, title } =
        entity.properties;
      if (first_name) parts.push(first_name);
      if (last_name) parts.push(last_name);
      if (email) parts.push(email);
      if (company) parts.push(company);
      if (title) parts.push(title);
    } else if (entity.type === 'Company') {
      const { company_name, industry, description, website } =
        entity.properties;
      if (company_name) parts.push(company_name);
      if (industry) parts.push(industry);
      if (description) parts.push(description);
      if (website) parts.push(website);
    } else if (entity.type === 'Email') {
      const { address, type: emailType, domain } = entity.properties;
      if (address) parts.push(address);
      if (emailType) parts.push(emailType);
      if (domain) parts.push(domain);
    } else if (entity.type === 'Phone') {
      const { number, type: phoneType, formatted } = entity.properties;
      if (number) parts.push(number);
      if (phoneType) parts.push(phoneType);
      if (formatted) parts.push(formatted);
    }

    return parts.filter(Boolean).join(' ');
  }

  /**
   * Determine the best merge strategy based on entity characteristics
   */
  determineMergeStrategy(
    primary: Entity,
    duplicates: Entity[]
  ): 'properties' | 'latest' | 'manual' {
    // Simple heuristic: if entities have different creation times, use latest
    const allEntities = [primary, ...duplicates];
    const createdTimes = allEntities
      .map((e) => e.created_at)
      .filter((t) => t !== undefined)
      .map((t) => new Date(t!).getTime());

    if (createdTimes.length === allEntities.length) {
      const timeSpread = Math.max(...createdTimes) - Math.min(...createdTimes);
      if (timeSpread > 24 * 60 * 60 * 1000) {
        // More than 1 day
        return 'latest';
      }
    }

    // If properties are significantly different, suggest manual merge
    let totalProperties = 0;
    let conflictingProperties = 0;

    const allProperties = new Set<string>();
    allEntities.forEach((e) =>
      Object.keys(e.properties).forEach((k) => allProperties.add(k))
    );

    for (const prop of allProperties) {
      totalProperties++;
      const values = allEntities
        .map((e) => e.properties[prop])
        .filter((v) => v !== undefined);
      const uniqueValues = new Set(values);
      if (uniqueValues.size > 1) {
        conflictingProperties++;
      }
    }

    const conflictRatio = conflictingProperties / totalProperties;
    return conflictRatio > 0.3 ? 'manual' : 'properties';
  }

  /**
   * Create a merged entity suggestion based on strategy
   */
  createMergedEntity(
    primary: Entity,
    duplicates: Entity[],
    strategy: string
  ): Entity {
    const merged = { ...primary };

    if (strategy === 'latest') {
      // Use the most recently created entity as base
      const allEntities = [primary, ...duplicates];
      const latest = allEntities.reduce((latest, current) =>
        current.created_at &&
        latest.created_at &&
        current.created_at > latest.created_at
          ? current
          : latest
      );
      merged.properties = { ...latest.properties };
      merged.name = latest.name;
    } else if (strategy === 'properties') {
      // Merge properties, preferring non-empty values
      for (const duplicate of duplicates) {
        for (const [key, value] of Object.entries(duplicate.properties)) {
          if (
            value &&
            (!merged.properties[key] || merged.properties[key] === '')
          ) {
            merged.properties[key] = value;
          }
        }
      }

      // Update name if primary name is less complete
      if (!merged.name && duplicates.length > 0) {
        merged.name = duplicates[0].name;
      } else if (merged.name && duplicates.length > 0) {
        // Choose the most complete name
        const allNames = [merged.name, ...duplicates.map((d) => d.name)];
        merged.name = allNames.reduce((longest, current) =>
          current && current.length > longest.length ? current : longest
        );
      }
    }
    // If strategy is 'manual', return the primary entity as-is

    return merged;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}