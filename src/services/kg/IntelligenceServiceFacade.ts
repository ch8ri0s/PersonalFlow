/**
 * IntelligenceServiceFacade - Backward-compatible facade for IntelligenceService
 *
 * This facade maintains 100% backward compatibility with the original IntelligenceService
 * while delegating to specialized services internally. All public methods and signatures
 * are preserved exactly as they were in the monolithic service.
 *
 * Architecture:
 * - Delegates to 5 specialized services
 * - Maintains all public method signatures
 * - Zero breaking changes for existing code
 * - Compatible with ServiceManager expectations
 *
 * @module IntelligenceServiceFacade
 */

import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';
import type { Entity } from './EntityService.types';
import type { TransformersService } from './TransformersService';
import type { HTMLParserService } from './HTMLParserService';
import type { StructuredOutputValidator } from './StructuredOutputValidator';
import type { AIProviderManager } from '../ai/AIProviderManager';
import type {
  EmbeddingOptions,
  EntityExtractionOptions,
  RelationshipInferenceOptions,
  DeduplicationOptions,
  ExtractedEntity,
  InferredRelation,
  DuplicationGroup,
  InsightGeneration,
} from './IntelligenceService.types';

// Import specialized services
import {
  EmbeddingService,
  EntityExtractionService,
  RelationshipInferenceService,
  DuplicationIntelligenceService,
  InsightsService,
} from './intelligence';

/**
 * Facade for IntelligenceService that delegates to specialized services
 */
export class IntelligenceServiceFacade extends BaseService {
  private embeddingService: EmbeddingService;
  private entityExtractionService: EntityExtractionService;
  private relationshipInferenceService: RelationshipInferenceService;
  private duplicationIntelligenceService: DuplicationIntelligenceService;
  private insightsService: InsightsService;

  constructor(
    db: DatabaseService,
    private entityService: any, // Will be injected
    private relationshipService: any, // Will be injected
    private searchService: any, // Will be injected
    private aiProvider?: AIProviderManager | TransformersService, // AI provider (new abstraction or legacy)
    private htmlParserService?: HTMLParserService, // Optional HTML parser service
    private validatorService?: StructuredOutputValidator // Optional validator service
  ) {
    super('IntelligenceService', db);

    // Determine if we're using new AIProviderManager or legacy TransformersService
    const transformersService = this.isAIProviderManager(aiProvider) ? undefined : aiProvider;

    // Initialize specialized services
    this.embeddingService = new EmbeddingService(
      db,
      entityService,
      transformersService
    );

    this.entityExtractionService = new EntityExtractionService(
      db,
      entityService,
      relationshipService,
      transformersService,
      htmlParserService,
      validatorService
    );

    this.relationshipInferenceService = new RelationshipInferenceService(
      db,
      entityService,
      searchService
    );

    this.duplicationIntelligenceService = new DuplicationIntelligenceService(
      db,
      entityService,
      searchService,
      transformersService
    );

    this.insightsService = new InsightsService(db, entityService, searchService);
  }

  protected async initializeService(): Promise<void> {
    // Initialize all specialized services
    await Promise.all([
      this.embeddingService.initialize(),
      this.entityExtractionService.initialize(),
      this.relationshipInferenceService.initialize(),
      this.duplicationIntelligenceService.initialize(),
      this.insightsService.initialize(),
    ]);
  }

  /**
   * Type guard to check if provider is AIProviderManager
   */
  private isAIProviderManager(provider: any): provider is AIProviderManager {
    return provider && typeof provider.getActiveProvider === 'function';
  }

  /**
   * Generate embeddings for text content
   * Delegates to: EmbeddingService
   */
  async generateEmbedding(
    options: EmbeddingOptions
  ): Promise<ServiceResult<Float32Array>> {
    return this.embeddingService.generateEmbedding(options);
  }

  /**
   * Store embedding for an entity
   * Delegates to: EmbeddingService
   */
  async storeEmbedding(
    entity_id: string,
    embedding: Float32Array
  ): Promise<ServiceResult<void>> {
    return this.embeddingService.storeEmbedding(entity_id, embedding);
  }

  /**
   * Extract entities from unstructured text and HTML
   * Delegates to: EntityExtractionService
   */
  async extractEntities(
    options: EntityExtractionOptions
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return this.entityExtractionService.extractEntities(options);
  }

  /**
   * Extract entities from HTML content
   * Delegates to: EntityExtractionService
   */
  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return this.entityExtractionService.extractEntitiesFromHTML(html);
  }

  /**
   * Process LinkedIn profile HTML
   * Delegates to: EntityExtractionService
   */
  async processLinkedInProfile(html: string): Promise<ServiceResult<any>> {
    return this.entityExtractionService.processLinkedInProfile(html);
  }

  /**
   * Process company website HTML
   * Delegates to: EntityExtractionService
   */
  async processCompanyWebsite(html: string): Promise<ServiceResult<any>> {
    return this.entityExtractionService.processCompanyWebsite(html);
  }

  /**
   * Infer potential relationships between entities
   * Delegates to: RelationshipInferenceService
   */
  async inferRelationships(
    options: RelationshipInferenceOptions
  ): Promise<ServiceResult<InferredRelation[]>> {
    return this.relationshipInferenceService.inferRelationships(options);
  }

  /**
   * Find and group duplicate entities
   * Delegates to: DuplicationIntelligenceService
   */
  async findDuplicateGroups(
    options: DeduplicationOptions
  ): Promise<ServiceResult<DuplicationGroup[]>> {
    return this.duplicationIntelligenceService.findDuplicateGroups(options);
  }

  /**
   * Find duplicates using transformers embeddings
   * Delegates to: DuplicationIntelligenceService
   */
  async findDuplicatesWithTransformers(
    entities: Entity[],
    threshold: number
  ): Promise<DuplicationGroup[]> {
    return this.duplicationIntelligenceService.findDuplicatesWithTransformers(
      entities,
      threshold
    );
  }

  /**
   * Convert entity to searchable text
   * Delegates to: DuplicationIntelligenceService
   */
  entityToSearchText(entity: Entity): string {
    return this.duplicationIntelligenceService.entityToSearchText(entity);
  }

  /**
   * Determine merge strategy
   * Delegates to: DuplicationIntelligenceService
   */
  determineMergeStrategy(
    primary: Entity,
    duplicates: Entity[]
  ): 'properties' | 'latest' | 'manual' {
    return this.duplicationIntelligenceService.determineMergeStrategy(
      primary,
      duplicates
    );
  }

  /**
   * Create merged entity
   * Delegates to: DuplicationIntelligenceService
   */
  createMergedEntity(
    primary: Entity,
    duplicates: Entity[],
    strategy: string
  ): Entity {
    return this.duplicationIntelligenceService.createMergedEntity(
      primary,
      duplicates,
      strategy
    );
  }

  /**
   * Generate insights about entities and their relationships
   * Delegates to: InsightsService
   */
  async generateInsights(
    entity_id: string
  ): Promise<ServiceResult<InsightGeneration[]>> {
    return this.insightsService.generateInsights(entity_id);
  }

  /**
   * Process and store insights as observations in the KG
   * Delegates to: InsightsService
   */
  async storeInsight(
    insight: InsightGeneration,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return this.insightsService.storeInsight(insight, userId);
  }

  /**
   * Get required fields for an entity type
   * Delegates to: InsightsService
   */
  getRequiredFieldsForEntity(entityType: any): string[] {
    return this.insightsService.getRequiredFieldsForEntity(entityType);
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}