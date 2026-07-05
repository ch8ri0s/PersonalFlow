// SPDX-License-Identifier: EUPL-1.2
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
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import type { AIProviderManager } from '../../ai/AIProviderManager';
import type { LLMProviderRegistry } from '../../ai/LLMProviderRegistry';
import type { SettingsService } from '../SettingsService';
import type {
  DeduplicationOptions,
  DuplicationGroup,
} from '../IntelligenceService.types';
import type { DuplicationAnalysis } from '../../ai/types';
import {
  readDedupFlags,
  analyzeDuplicationViaLLM,
} from './helpers/LLMExtractionHelpers';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';

interface DuplicationLLMDependencies {
  llmRegistry?: LLMProviderRegistry;
  settingsService?: SettingsService;
}

export class DuplicationIntelligenceService extends BaseService {
  private readonly llmRegistry?: LLMProviderRegistry;
  private readonly settingsService?: SettingsService;

  constructor(
    db: IDatabaseAccess,
    private entityService: any, // Will be injected
    private searchService: any, // Will be injected
    private aiProvider?: AIProviderManager, // AI provider abstraction
    llmDeps?: DuplicationLLMDependencies
  ) {
    super('DuplicationIntelligenceService', db as any);
    this.llmRegistry = llmDeps?.llmRegistry;
    this.settingsService = llmDeps?.settingsService;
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
    return safeExecute(() => this.findDuplicateGroupsImpl(options), {
      service: this.serviceName,
      operation: 'findDuplicateGroups',
    });
  }

  /**
   * Implementation of findDuplicateGroups
   */
  private async findDuplicateGroupsImpl(
    options: DeduplicationOptions
  ): Promise<DuplicationGroup[]> {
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

    return this.findDuplicateGroupsUsingSearch(
      entitiesToAnalyze,
      similarity_threshold
    );
  }

  /**
   * Analyze two entity texts for duplication using LLM via registry (Story 29.5)
   * Feature-flag gated: uses LLMProviderRegistry when ai.useRegistryForDedup is true.
   * Falls back to existing AIProviderManager path otherwise.
   */
  async analyzeDuplication(
    text1: string,
    text2: string
  ): Promise<DuplicationAnalysis> {
    const { useRegistry, forceRegistry } = await readDedupFlags(
      this.settingsService
    );

    if ((useRegistry || forceRegistry) && this.llmRegistry) {
      const modelId = await this.llmRegistry.selectModel('dedup');
      if (modelId) {
        try {
          const result = await analyzeDuplicationViaLLM(
            text1,
            text2,
            this.llmRegistry
          );
          logger.info('Dedup analysis via LLM registry', {
            provider: modelId.split(':')[0],
            isDuplicate: result.isDuplicate,
          });
          return result; // Mutually exclusive — do NOT also call SLM (AC #6)
        } catch (err) {
          logger.warn('LLM registry dedup failed, falling back', { err });
          if (forceRegistry) {
            return {
              isDuplicate: false,
              confidence: 0,
              reasoning: 'AI provider unavailable',
              method: 'error',
            };
          }
        }
      } else if (forceRegistry) {
        return {
          isDuplicate: false,
          confidence: 0,
          reasoning: 'AI provider unavailable',
          method: 'error',
        };
      }
    }

    if (!this.aiProvider) {
      return {
        isDuplicate: false,
        confidence: 0,
        reasoning: 'No AI provider available',
        method: 'none',
      };
    }

    return this.aiProvider.analyzeForDuplication(text1, text2);
  }

  /**
   * Find duplicate groups using search service
   */
  private async findDuplicateGroupsUsingSearch(
    entitiesToAnalyze: Entity[],
    similarity_threshold: number
  ): Promise<DuplicationGroup[]> {
    const groups: DuplicationGroup[] = [];
    const processed = new Set<string>();

    for (const entity of entitiesToAnalyze) {
      if (processed.has(entity.id)) continue;

      const duplicates = await this.findDuplicatesForSingleEntity(
        entity,
        similarity_threshold,
        processed
      );

      if (duplicates.length > 0) {
        const group = this.createDuplicateGroup(entity, duplicates, processed);
        groups.push(group);
      }
    }

    return groups;
  }

  /**
   * Find duplicates for a single entity using search service
   */
  private async findDuplicatesForSingleEntity(
    entity: Entity,
    similarity_threshold: number,
    processed: Set<string>
  ): Promise<Entity[]> {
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

    return (
      searchResult.data
        ?.filter(
          (result: any) =>
            result.entity.id !== entity.id && !processed.has(result.entity.id)
        )
        .map((result: any) => result.entity) || []
    );
  }

  /**
   * Create a duplicate group and mark entities as processed
   */
  private createDuplicateGroup(
    entity: Entity,
    duplicates: Entity[],
    processed: Set<string>
  ): DuplicationGroup {
    // Mark all entities in this group as processed
    processed.add(entity.id);
    duplicates.forEach((dup: any) => processed.add(dup.id));

    // Determine merge strategy
    const mergeStrategy = this.determineMergeStrategy(entity, duplicates);

    return {
      primary_entity: entity,
      duplicates,
      confidence: 0.8, // Default confidence when using search service
      merge_strategy: mergeStrategy,
      suggested_merge: this.createMergedEntity(
        entity,
        duplicates,
        mergeStrategy
      ),
    };
  }

  /**
   * Find duplicates using AI provider embeddings
   */
  async findDuplicatesWithTransformers(
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]> {
    if (!this.aiProvider) return [];

    const embeddingMap = await this.generateEmbeddingMap(entities);
    return this.findSimilarEntities(entities, embeddingMap, threshold);
  }

  /**
   * Expected embedding dimensionality (Xenova/all-MiniLM-L6-v2). A stored
   * `entities.embedding` BLOB with a different length is treated as stale/
   * incompatible and regenerated rather than used as-is.
   */
  private static readonly EMBEDDING_DIMENSIONS = 384;

  /**
   * Reinterpret a SQLite BLOB-as-Buffer as a Float32Array view over the same
   * underlying bytes. Mirrors
   * `workflows/duplicateMatchStrategies.ts#bufferToFloat32`. Returns null when
   * there is no buffer or it isn't 4-byte aligned.
   */
  private bufferToFloat32(buf?: Buffer): Float32Array | null {
    if (!buf || buf.byteLength % 4 !== 0) return null;
    return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  }

  /**
   * Generate embeddings for all entities, reusing the persisted
   * `entities.embedding` BLOB (Story 45 embedding pipeline) whenever an
   * entity already carries one of the expected dimensionality, and only
   * invoking the AI provider — a model forward pass on the Electron main
   * process — for entities that still lack a usable stored embedding.
   * Newly generated embeddings are used for this scan only; persisting them
   * is out of scope here (owned by the embedding pipeline).
   */
  private async generateEmbeddingMap(
    entities: Entity[]
  ): Promise<Map<string, Float32Array>> {
    const embeddingMap = new Map<string, Float32Array>();

    for (const entity of entities) {
      const stored = this.bufferToFloat32(entity.embedding);
      if (
        stored &&
        stored.length === DuplicationIntelligenceService.EMBEDDING_DIMENSIONS
      ) {
        embeddingMap.set(entity.id, stored);
        continue;
      }

      const text = this.entityToSearchText(entity);
      const embedding = await this.aiProvider!.generateEmbedding(text);
      embeddingMap.set(
        entity.id,
        embedding instanceof Float32Array
          ? embedding
          : new Float32Array(embedding)
      );
    }

    return embeddingMap;
  }

  /**
   * Find similar entities using cosine similarity
   */
  private findSimilarEntities(
    entities: Entity[],
    embeddingMap: Map<string, Float32Array>,
    threshold: number
  ): DuplicationGroup[] {
    const groups: DuplicationGroup[] = [];
    const processed = new Set<string>();

    const context = { entities, embeddingMap, threshold, processed };

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      if (processed.has(entity.id)) continue;

      const entityEmbedding = embeddingMap.get(entity.id);
      if (!entityEmbedding) continue;

      const duplicateEntities = this.findDuplicatesForEntity(
        i,
        entityEmbedding,
        context
      );

      if (duplicateEntities.length > 0) {
        processed.add(entity.id);
        groups.push(
          this.createDuplicationGroup(entity, duplicateEntities, threshold)
        );
      }
    }

    return groups;
  }

  /**
   * Find duplicates for a single entity
   */
  private findDuplicatesForEntity(
    currentIndex: number,
    entityEmbedding: Float32Array,
    context: {
      entities: Entity[];
      embeddingMap: Map<string, Float32Array>;
      threshold: number;
      processed: Set<string>;
    }
  ): Entity[] {
    const duplicateEntities: Entity[] = [];
    const { entities, embeddingMap, threshold, processed } = context;

    for (let j = 0; j < entities.length; j++) {
      if (j === currentIndex || processed.has(entities[j].id)) continue;

      const otherEmbedding = embeddingMap.get(entities[j].id);
      if (!otherEmbedding) continue;

      const similarity = this.cosineSimilarity(entityEmbedding, otherEmbedding);

      if (similarity >= threshold) {
        duplicateEntities.push(entities[j]);
        processed.add(entities[j].id);
      }
    }

    return duplicateEntities;
  }

  /**
   * Create a duplication group from entity and its duplicates
   */
  private createDuplicationGroup(
    entity: Entity,
    duplicateEntities: Entity[],
    confidence: number
  ): DuplicationGroup {
    return {
      primary_entity: entity,
      duplicates: duplicateEntities,
      confidence,
      merge_strategy: this.determineMergeStrategy(entity, duplicateEntities),
      suggested_merge: this.createMergedEntity(
        entity,
        duplicateEntities,
        'properties'
      ),
    };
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
    const parts: string[] = [entity.name || '', entity.type];
    const props = entity.properties || {};

    const typeHandlers: Record<string, () => void> = {
      Contact: () => this.addContactProperties(parts, props),
      Company: () => this.addCompanyProperties(parts, props),
      Email: () => this.addEmailProperties(parts, props),
      Phone: () => this.addPhoneProperties(parts, props),
    };

    const handler = typeHandlers[entity.type];
    if (handler) {
      handler();
    }

    return parts.filter(Boolean).join(' ');
  }

  /**
   * Add Contact-specific properties to search text
   */
  private addContactProperties(
    parts: string[],
    props: Record<string, any>
  ): void {
    const { first_name, last_name, email, company, title } = props;
    this.addPropertyValues(parts, [
      first_name,
      last_name,
      email,
      company,
      title,
    ]);
  }

  /**
   * Add Company-specific properties to search text
   */
  private addCompanyProperties(
    parts: string[],
    props: Record<string, any>
  ): void {
    const { company_name, industry, description, website } = props;
    this.addPropertyValues(parts, [
      company_name,
      industry,
      description,
      website,
    ]);
  }

  /**
   * Add Email-specific properties to search text
   */
  private addEmailProperties(
    parts: string[],
    props: Record<string, any>
  ): void {
    const { address, type: emailType, domain } = props;
    this.addPropertyValues(parts, [address, emailType, domain]);
  }

  /**
   * Add Phone-specific properties to search text
   */
  private addPhoneProperties(
    parts: string[],
    props: Record<string, any>
  ): void {
    const { number, type: phoneType, formatted } = props;
    this.addPropertyValues(parts, [number, phoneType, formatted]);
  }

  /**
   * Add property values to parts array if they exist
   */
  private addPropertyValues(parts: string[], values: any[]): void {
    for (const value of values) {
      if (value) {
        parts.push(value);
      }
    }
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
      Object.keys(e.properties || {}).forEach((k) => allProperties.add(k))
    );

    for (const prop of Array.from(allProperties)) {
      totalProperties++;
      const values = allEntities
        .map((e) => (e.properties || {})[prop])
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

    const strategyHandlers: Record<string, () => void> = {
      latest: () => this.mergeUsingLatestStrategy(merged, primary, duplicates),
      properties: () => this.mergeUsingPropertiesStrategy(merged, duplicates),
    };

    const handler = strategyHandlers[strategy];
    if (handler) {
      handler();
    }

    return merged;
  }

  /**
   * Merge entities using the 'latest' strategy
   */
  private mergeUsingLatestStrategy(
    merged: Entity,
    primary: Entity,
    duplicates: Entity[]
  ): void {
    const allEntities = [primary, ...duplicates];
    const latest = this.findLatestEntity(allEntities);

    merged.properties = { ...(latest.properties || {}) };
    merged.name = latest.name;
  }

  /**
   * Find the most recently created entity
   */
  private findLatestEntity(entities: Entity[]): Entity {
    return entities.reduce((latest, current) => {
      if (!current.created_at || !latest.created_at) return latest;
      return current.created_at > latest.created_at ? current : latest;
    });
  }

  /**
   * Merge entities using the 'properties' strategy
   */
  private mergeUsingPropertiesStrategy(
    merged: Entity,
    duplicates: Entity[]
  ): void {
    this.mergeProperties(merged, duplicates);
    this.mergeName(merged, duplicates);
  }

  /**
   * Merge properties, preferring non-empty values
   */
  private mergeProperties(merged: Entity, duplicates: Entity[]): void {
    for (const duplicate of duplicates) {
      const duplicateProps = duplicate.properties || {};

      for (const [key, value] of Object.entries(duplicateProps)) {
        if (this.shouldMergeProperty(merged, key, value)) {
          if (!merged.properties) merged.properties = {};
          merged.properties[key] = value;
        }
      }
    }
  }

  /**
   * Check if a property should be merged
   */
  private shouldMergeProperty(
    merged: Entity,
    key: string,
    value: any
  ): boolean {
    if (!value) return false;

    const mergedProps = merged.properties || {};
    const existingValue = mergedProps[key];

    return !existingValue || existingValue === '';
  }

  /**
   * Merge name, choosing the most complete one
   */
  private mergeName(merged: Entity, duplicates: Entity[]): void {
    if (!duplicates.length) return;

    if (!merged.name) {
      merged.name = duplicates[0].name;
      return;
    }

    const allNames = [
      merged.name,
      ...duplicates.map((d) => d.name).filter(Boolean),
    ];
    const longest = this.findLongestName(allNames);

    if (longest) {
      merged.name = longest;
    }
  }

  /**
   * Find the longest name from a list
   */
  private findLongestName(
    names: (string | null | undefined)[]
  ): string | undefined {
    const result = names.reduce((longest, current) => {
      if (!current || !longest) return longest || current;
      return current.length > longest.length ? current : longest;
    });
    return result ?? undefined;
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
