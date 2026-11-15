// SPDX-License-Identifier: EUPL-1.2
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
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Entity } from './EntityService.types';
import type { HTMLParserService } from './HTMLParserService';
import type { StructuredOutputValidator } from './StructuredOutputValidator';
import type { AIProviderManager } from '../ai/AIProviderManager';
import {
  LinkedInProfileEnricher,
  type EnrichResult,
} from './intelligence/linkedin/LinkedInProfileEnricher';
import type { ExtractRichProfileInput } from './intelligence/linkedin/LinkedInProfileLLMExtractor';
import type {
  EmbeddingOptions,
  EntityExtractionOptions,
  RelationshipInferenceOptions,
  DeduplicationOptions,
  ExtractedEntity,
  InferredRelation,
  DuplicationGroup,
  InsightGeneration,
  GapSignal,
  GapAnalysisOptions,
  GapRollup,
  GapReviewOptions,
  GapReviewPage,
  GapDispositionRecord,
  RecordGapDispositionOptions,
} from './IntelligenceService.types';
import type { AIStatus } from '../ai/types';
import type { LLMProviderRegistry } from '../ai/LLMProviderRegistry';
import type { SettingsService } from './SettingsService';
import type {
  QueueStatus,
  ProgressListener,
  EmbeddingQueueStatus,
  EmbeddingProgressListener,
  EmbeddingResult,
} from './intelligence';

// Import specialized services
import {
  EmbeddingService,
  EntityExtractionService,
  RelationshipInferenceService,
  DuplicationIntelligenceService,
  InsightsService,
} from './intelligence';
import type { SuggestionApprovalService } from './workflows/SuggestionApprovalService';
import { safeExecute } from '../../utils/modernErrorHandling';
import { CompanyRelationManager } from './workflows/contactRelation/company/CompanyRelationManager';
import { TransactionManager } from './TransactionManager';
import { AISuggestionRepositoryFacade } from '../../repositories/aiSuggestion/AISuggestionRepositoryFacade';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import {
  CareerHistoryBackfillService,
  type BackfillProfile,
  type BackfillOptions,
  type BackfillResult,
  type BackfillDeps,
} from './intelligence/linkedin/CareerHistoryBackfillService';
import type { AuditLogService } from './privacy/AuditLogService';
import type { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from './graphChange/GraphChangePort';

/**
 * Facade for IntelligenceService that delegates to specialized services
 */
export class IntelligenceServiceFacade extends BaseService {
  private readonly embeddingService: EmbeddingService;
  private readonly entityExtractionService: EntityExtractionService;
  private readonly relationshipInferenceService: RelationshipInferenceService;
  private readonly duplicationIntelligenceService: DuplicationIntelligenceService;
  private readonly insightsService: InsightsService;
  private readonly graphChangePort: GraphChangePort;

  // eslint-disable-next-line max-params
  constructor(
    db: IDatabaseAccess,
    private readonly entityService: any, // Will be injected
    private readonly relationshipService: any, // Will be injected
    private readonly searchService: any, // Will be injected
    private readonly aiProvider?: AIProviderManager, // AI provider abstraction
    private readonly htmlParserService?: HTMLParserService, // Optional HTML parser service
    private readonly validatorService?: StructuredOutputValidator, // Optional validator service
    private readonly suggestionService?: SuggestionApprovalService, // Optional suggestion service for human-in-the-loop
    private readonly auditLogService?: AuditLogService,
    private readonly entityRepository?: IEntityRepository,
    llmDeps?: {
      llmRegistry?: LLMProviderRegistry;
      settingsService?: SettingsService;
      /**
       * AD-28 (Story 80.3): outward channel for writes this facade makes
       * outside the entity / relationship facades (gap dispositions,
       * career-backfill observations and suggestions). Defaults to no-op.
       */
      graphChangePort?: GraphChangePort;
    }
  ) {
    super('IntelligenceService', db as any);
    this.graphChangePort = llmDeps?.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;

    // EmbeddingService now routes all persistence through the canonical
    // repository layer, so entityRepository is required (no direct-SQL
    // fallback remains). Production always wires repositoryManager.entities.
    if (!entityRepository) {
      throw new Error(
        'IntelligenceServiceFacade requires entityRepository for EmbeddingService persistence'
      );
    }

    // Initialize specialized services with AI provider
    this.embeddingService = new EmbeddingService(
      db,
      entityService,
      entityRepository,
      aiProvider
    );

    this.entityExtractionService = new EntityExtractionService(db, {
      entityService,
      relationshipService,
      aiProvider,
      htmlParserService,
      validatorService,
      suggestionService,
      llmRegistry: llmDeps?.llmRegistry,
      settingsService: llmDeps?.settingsService,
    });

    this.relationshipInferenceService = new RelationshipInferenceService(
      db,
      entityService,
      searchService
    );

    this.duplicationIntelligenceService = new DuplicationIntelligenceService(
      db,
      entityService,
      searchService,
      aiProvider,
      {
        llmRegistry: llmDeps?.llmRegistry,
        settingsService: llmDeps?.settingsService,
      }
    );

    this.insightsService = new InsightsService(
      db,
      entityService,
      searchService,
      relationshipService,
      this.graphChangePort
    );
  }

  /** Inject ActivityRegistryService (Story 15.3) — forwards to embedding queue */
  setActivityRegistry(
    registry: import('./orchestration/ActivityRegistryService').ActivityRegistryService
  ): void {
    this.embeddingService.setActivityRegistry(registry);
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
   * Log an audit event for intelligence operations
   */
  private async logAuditEvent(
    description: string,
    metadata?: Record<string, unknown>
  ): Promise<void> {
    if (!this.auditLogService) return;
    try {
      await this.auditLogService.logEvent('ai_processing', description, {
        processed_locally: true,
        metadata_json: metadata ? JSON.stringify(metadata) : undefined,
      });
    } catch {
      // Don't fail the main operation
    }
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
    const result = await this.entityExtractionService.extractEntities(options);
    if (result.success && result.data) {
      await this.logAuditEvent(
        `AI entity extraction: ${result.data.length} entities extracted`,
        { entity_count: result.data.length, source: options.url || 'text' }
      );
    }
    return result;
  }

  /**
   * Extract entities from HTML content
   * Delegates to: EntityExtractionService
   */
  async extractEntitiesFromHTML(html: string): Promise<ServiceResult<any[]>> {
    return this.entityExtractionService.extractEntitiesFromHTML(html);
  }

  /**
   * LLM-assisted rich LinkedIn profile extraction (P3). Takes captured
   * profile content (visible text + optional Voyager JSON) and returns a
   * validated rich profile (experiences/education/skills/about) via the
   * active AI provider. Routing follows `ai.mode` (local gemma → Ollama →
   * consented cloud) — model choice is configuration, not code.
   *
   * Delegates to: LinkedInProfileEnricher (→ AIProviderManager.chat()).
   * Returns a typed `provider_unavailable` result rather than throwing when
   * no AI provider is configured/available.
   */
  async enrichLinkedInProfile(
    input: ExtractRichProfileInput
  ): Promise<EnrichResult> {
    if (!this.aiProvider) {
      return {
        success: false,
        error: 'provider_unavailable',
        detail: 'AI provider is not configured.',
      };
    }
    const ai = this.aiProvider;
    const enricher = new LinkedInProfileEnricher({
      // Forward `options` — the extractor's raised retry budget for a
      // truncated reply (DW-10) is inert in production without it.
      chat: (messages, options) => ai.chat(messages, options),
      getStatus: async () => {
        const status = await ai.getAIStatus();
        // Gate on chat serveability, not the coarse `available` (Story
        // 51.2, AC6): enrichment IS a chat call, and `available` was the
        // exact false positive of UU-1 (provider "available" while chat()
        // threw). The enricher port stays narrow.
        return {
          available: status.available && status.capabilities.chat,
          provider: status.provider,
        };
      },
    });
    return enricher.enrich(input);
  }

  /**
   * Story 56.3 — persist an extracted rich-profile's `experiences[]` as dated
   * historical `works_at` relations (the write step `enrichLinkedInProfile`
   * deliberately stops before). Composes the canonical company-resolve +
   * works_at writer, dedups by company+period, and routes different-company
   * overlaps to the Review Inbox as `employment_conflict` suggestions.
   *
   * Wiring: CompanyRelationManager holds the TransactionManager (each write is
   * atomic + the resolved company is committed before the relation validator
   * runs); the backfill itself is NOT given one — nesting has no guard and the
   * backfill is idempotent, so a mid-batch retry is safe.
   */
  async backfillCareerHistory(
    contactId: string,
    profile: BackfillProfile,
    options: BackfillOptions
  ): Promise<ServiceResult<BackfillResult>> {
    return safeExecute(
      async () => {
        const db = this.db as unknown as IDatabaseAccess;
        const companyRelationManager = new CompanyRelationManager({
          entityService: this.entityService,
          relationshipService: this.relationshipService,
          searchService: this.searchService,
          transactionManager: new TransactionManager(db),
        });
        const deps = {
          companyRelationManager,
          relationshipService: this.relationshipService,
          suggestionRepo: new AISuggestionRepositoryFacade(db, {
            graphChangePort: this.graphChangePort,
          }),
          observationRepo: new ObservationRepository(db),
          entityService: this.entityService, // review P6 — resolve existing company names
        } as unknown as BackfillDeps;
        const service = new CareerHistoryBackfillService(deps);
        const result = await service.backfill(contactId, profile, options);
        // Companies and works_at endpoints are announced by the facades; the
        // provenance observations are not, so announce the contact (AD-28).
        this.graphChangePort.emit({
          entity_type: 'Contact',
          operation: 'updated',
          entity_ids: [contactId],
        });
        return result;
      },
      { service: this.serviceName, operation: 'backfillCareerHistory' }
    );
  }

  /**
   * Extract entities and stage them as suggestions for human review
   * This is the recommended method for AI extraction as it respects human-in-the-loop
   * Delegates to: EntityExtractionService
   */
  async extractAndStageSuggestions(
    options: EntityExtractionOptions & { sourceContext?: string }
  ): Promise<ServiceResult<string[]>> {
    return this.entityExtractionService.extractAndStageSuggestions(options);
  }

  /**
   * Process company website HTML
   * Delegates to: EntityExtractionService
   */
  async processCompanyWebsite(
    html: string
  ): Promise<ServiceResult<ExtractedEntity[]>> {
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
   * Deterministic per-contact gap analysis (Epic 49)
   * Delegates to: InsightsService → GapAnalysisService
   */
  async gapAnalysis(
    entity_id: string,
    options?: GapAnalysisOptions
  ): Promise<ServiceResult<GapSignal[]>> {
    return this.insightsService.gapAnalysis(entity_id, options);
  }

  /**
   * Graph-wide count of contacts per gap type (Epic 49, Story 49.2)
   * Delegates to: InsightsService
   */
  async gapRollup(): Promise<ServiceResult<GapRollup>> {
    return this.insightsService.gapRollup();
  }

  /**
   * One page of the prioritized "What to Fix" list (Epic 49, Story 49.5)
   * Delegates to: InsightsService
   */
  async gapReview(
    options?: GapReviewOptions
  ): Promise<ServiceResult<GapReviewPage>> {
    return this.insightsService.gapReview(options);
  }

  /**
   * Dismiss, snooze or clear a contact's gap (Epic 49, Story 49.4)
   * Delegates to: InsightsService → GapDispositionRecorder
   */
  async recordGapDisposition(
    options: RecordGapDispositionOptions
  ): Promise<ServiceResult<GapDispositionRecord>> {
    return this.insightsService.recordGapDisposition(options);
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

  // ===== EXTRACTION QUEUE METHODS =====

  /**
   * Enqueue an extraction request for async processing
   * Delegates to: EntityExtractionService
   */
  async enqueueExtraction(
    options: EntityExtractionOptions,
    priority = 0
  ): Promise<ServiceResult<string>> {
    return this.entityExtractionService.enqueueExtraction(options, priority);
  }

  /**
   * Get the result of a queued extraction request
   * Delegates to: EntityExtractionService
   */
  async getExtractionResult(
    requestId: string
  ): Promise<ServiceResult<ExtractedEntity[]>> {
    return this.entityExtractionService.getExtractionResult(requestId);
  }

  /**
   * Cancel a queued extraction request
   * Delegates to: EntityExtractionService
   */
  cancelExtraction(requestId: string): ServiceResult<boolean> {
    return this.entityExtractionService.cancelExtraction(requestId);
  }

  /**
   * Get extraction queue status
   * Delegates to: EntityExtractionService
   */
  getExtractionQueueStatus(): ServiceResult<QueueStatus> {
    return {
      success: true,
      data: this.entityExtractionService.getQueueStatus(),
    };
  }

  /**
   * Get position of a request in the extraction queue
   * Delegates to: EntityExtractionService
   */
  getExtractionQueuePosition(requestId: string): number {
    return this.entityExtractionService.getQueuePosition(requestId);
  }

  /**
   * Add a progress listener for extraction events
   * Delegates to: EntityExtractionService
   */
  addExtractionProgressListener(listener: ProgressListener): void {
    this.entityExtractionService.addProgressListener(listener);
  }

  /**
   * Remove an extraction progress listener
   * Delegates to: EntityExtractionService
   */
  removeExtractionProgressListener(listener: ProgressListener): void {
    this.entityExtractionService.removeProgressListener(listener);
  }

  // ===== EMBEDDING QUEUE METHODS =====

  /**
   * Queue embedding generation for an entity
   * Delegates to: EmbeddingService
   */
  async queueEntityEmbedding(
    entity: Entity,
    priority = 0
  ): Promise<ServiceResult<string>> {
    return this.embeddingService.queueEntityEmbedding(entity, priority);
  }

  /**
   * Queue embedding for entity update with change detection
   * Delegates to: EmbeddingService
   */
  async queueEntityEmbeddingUpdate(
    oldEntity: Entity,
    newEntity: Entity,
    priority = 0
  ): Promise<ServiceResult<string | null>> {
    return this.embeddingService.queueEntityUpdate(
      oldEntity,
      newEntity,
      priority
    );
  }

  /**
   * Queue batch of entities for embedding
   * Delegates to: EmbeddingService
   */
  async queueBatchEmbedding(
    entities: Entity[],
    basePriority = 0
  ): Promise<ServiceResult<string[]>> {
    return this.embeddingService.queueBatch(entities, basePriority);
  }

  /**
   * Get embedding queue status
   * Delegates to: EmbeddingService
   */
  getEmbeddingQueueStatus(): ServiceResult<EmbeddingQueueStatus> {
    return {
      success: true,
      data: this.embeddingService.getQueueStatus(),
    };
  }

  /**
   * Get position of request in embedding queue
   * Delegates to: EmbeddingService
   */
  getEmbeddingQueuePosition(requestId: string): number {
    return this.embeddingService.getQueuePosition(requestId);
  }

  /**
   * Get result of an embedding request
   * Delegates to: EmbeddingService
   */
  async getEmbeddingResult(
    requestId: string
  ): Promise<ServiceResult<EmbeddingResult>> {
    return this.embeddingService.getResult(requestId);
  }

  /**
   * Cancel an embedding request
   * Delegates to: EmbeddingService
   */
  cancelEmbeddingRequest(requestId: string): ServiceResult<boolean> {
    return {
      success: true,
      data: this.embeddingService.cancelRequest(requestId),
    };
  }

  /**
   * Add a progress listener for embedding events
   * Delegates to: EmbeddingService
   */
  addEmbeddingProgressListener(listener: EmbeddingProgressListener): void {
    this.embeddingService.addProgressListener(listener);
  }

  /**
   * Remove an embedding progress listener
   * Delegates to: EmbeddingService
   */
  removeEmbeddingProgressListener(listener: EmbeddingProgressListener): void {
    this.embeddingService.removeProgressListener(listener);
  }

  // ===== EMBEDDING BACKFILL METHODS =====

  /**
   * Find entities that need embeddings
   * Delegates to: EmbeddingService
   */
  async findEntitiesNeedingEmbeddings(
    options: {
      entityTypes?: string[];
      limit?: number;
      includeRetries?: boolean;
    } = {}
  ): Promise<ServiceResult<Entity[]>> {
    return this.embeddingService.findEntitiesNeedingEmbeddings(options);
  }

  /**
   * Backfill embeddings for existing entities
   * Finds entities without embeddings and queues them for generation.
   * Delegates to: EmbeddingService
   */
  async backfillEmbeddings(
    options: {
      entityTypes?: string[];
      batchSize?: number;
      maxTotal?: number;
      priority?: number;
    } = {}
  ): Promise<ServiceResult<{ queued: number; skipped: number }>> {
    return this.embeddingService.backfillEmbeddings(options);
  }

  /**
   * Get embedding coverage statistics
   * Delegates to: EmbeddingService
   */
  async getEmbeddingCoverage(entityTypes?: string[]): Promise<
    ServiceResult<{
      total: number;
      withEmbeddings: number;
      pending: number;
      failed: number;
      none: number;
      coverage: number;
    }>
  > {
    return this.embeddingService.getEmbeddingCoverage(entityTypes);
  }

  // ===== AI STATUS METHODS =====

  /**
   * Get overall AI provider status
   * Delegates to: AIProviderManager
   */
  async getAIStatus(): Promise<ServiceResult<AIStatus>> {
    if (!this.aiProvider) {
      return {
        success: true,
        data: {
          available: false,
          provider: null,
          degradedFeatures: [
            'semantic-search',
            'entity-extraction',
            'duplicate-detection',
            'embedding-generation',
          ],
          lastCheckedAt: null,
          providerDetails: {},
          capabilities: { chat: false, generate: false, embed: false },
        },
      };
    }

    const status = await this.aiProvider.getAIStatus();
    return {
      success: true,
      data: status,
    };
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
