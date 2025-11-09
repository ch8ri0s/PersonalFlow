/**
 * DuplicationIntelligenceService - Specialized service for duplicate detection and merging
 *
 * This service handles:
 * - Finding duplicate entities using similarity matching
 * - Advanced duplicate detection with AI embeddings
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
import type { AIProviderManager } from '../../ai/AIProviderManager';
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
    private aiProvider?: AIProviderManager // AI provider abstraction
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

        // Use AI provider for better duplicate detection if available
        if (this.aiProvider && options.auto_merge) {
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
   * Find duplicates using AI provider embeddings
   */
  async findDuplicatesWithTransformers(
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]> {
    if (!this.aiProvider) return [];

    const groups: DuplicationGroup[] = [];
    const processed = new Set<string>();

    // Generate embeddings for all entities
    const entityTexts = entities.map((e) => this.entityToSearchText(e));
    const embeddings: Float32Array[] = [];

    for (const text of entityTexts) {
      const embedding = await this.aiProvider.generateEmbedding(text);
      embeddings.push(embedding instanceof Float32Array ? embedding : new Float32Array(embedding));
    }

    // Build embedding map
    const embeddingMap = new Map<string, Float32Array>();
    for (let i = 0; i < entities.length; i++) {
      embeddingMap.set(entities[i].id, embeddings[i]);
    }

    // Find similar entities using cosine similarity
    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (processed.has(entity.id)) continue;

      const entityEmbedding = embeddingMap.get(entity.id);
      if (!entityEmbedding) continue;

      const duplicateEntities: Entity[] = [];

      // Compare with all other entities
      for (let j = 0; j < entities.length; j++) {
        if (i === j || processed.has(entities[j].id)) continue;

        const otherEmbedding = embeddingMap.get(entities[j].id);
        if (!otherEmbedding) continue;

        // Calculate cosine similarity
        const similarity = this.cosineSimilarity(entityEmbedding, otherEmbedding);

        if (similarity >= threshold) {
          duplicateEntities.push(entities[j]);
          processed.add(entities[j].id);
        }
      }

      if (duplicateEntities.length > 0) {
        processed.add(entity.id);

        // Use LLM for advanced deduplication analysis
        let confidence = threshold;
        if (duplicateEntities.length === 1 && this.aiProvider) {
          const prompt = `Analyze if these two entities are duplicates:\n1. ${this.entityToSearchText(entity)}\n2. ${this.entityToSearchText(duplicateEntities[0])}\nRespond with a confidence score (0.0-1.0) and reasoning.`;
          const analysis = await this.aiProvider.generateText(prompt);
          // Parse confidence from response (simplified)
          const confidenceMatch = analysis.match(/(\d+\.?\d*)/);
          if (confidenceMatch) {
            confidence = Math.min(1.0, parseFloat(confidenceMatch[1]));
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

    return groups;
  }

  /**
   * Calculate cosine similarity between two embeddings
   */
  private cosineSimilarity(a: Float32Array, b: Float32Array): number {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const magnitude = Math.sqrt(normA) * Math.sqrt(normB);
    return magnitude === 0 ? 0 : dotProduct / magnitude;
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