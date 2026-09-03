// SPDX-License-Identifier: EUPL-1.2
/**
 * Public facade for the Transformers.js wrapper. Composes the six
 * sub-services (pipeline manager, embedding, text generation, entity
 * extraction, sender classification, duplication analysis) and delegates
 * each public method to the right one.
 *
 * Vector similarity search previously lived here (`findSimilar`, backed by
 * an in-memory linear scan over all embedded entities) but has been
 * superseded by the `vec_entities` sqlite-vec KNN index — see
 * `EntityRepositoryFacade.findSimilar` / `EntityQueryRepository.findSimilar`.
 *
 * Phase 2.1a split — replaces the monolithic `TransformersService` class
 * (916 LOC) with a thin facade + per-concern modules. The legacy file
 * `src/services/kg/TransformersService.ts` re-exports this class as
 * `TransformersService` so existing imports keep working unchanged.
 */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Message } from '../../ai/types';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity } from '../EntityService.types';
import { EntityRepository } from '../../../repositories/EntityRepository';
import type {
  TransformersConfig,
  EmbeddingResult,
  TextGenerationOptions,
} from './TransformersFacade.types';
import {
  TransformersPipelineManager,
  type DownloadProgressEvent,
} from './pipeline/TransformersPipelineManager';
import { EmbeddingService } from './embeddings/EmbeddingService';
import { TextGenerationService } from './text/TextGenerationService';
import { EntityExtractionService } from './extraction/EntityExtractionService';
import { SenderClassificationService } from './extraction/SenderClassificationService';
import { DuplicationAnalysisService } from './extraction/DuplicationAnalysisService';
import type { IsolatedInferenceClient } from '../../ai/process/protocol';

const DEFAULT_CONFIG: TransformersConfig = {
  useLocalModels: true,
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',
  textModel: 'onnx-community/gemma-3-1b-it-ONNX',
  cacheModels: true,
  modelsPath: './models',
};

export class TransformersFacade extends BaseService {
  protected initialized: boolean = false;
  private readonly pipelineManager: TransformersPipelineManager;
  private readonly embeddingService: EmbeddingService;
  private readonly textGenerationService: TextGenerationService;
  private readonly entityExtractionService: EntityExtractionService;
  private readonly senderClassificationService: SenderClassificationService;
  private readonly duplicationAnalysisService: DuplicationAnalysisService;

  constructor(
    db: IDatabaseAccess,
    config?: Partial<TransformersConfig>,
    isolated?: IsolatedInferenceClient
  ) {
    super('TransformersService', db as any);
    const mergedConfig: TransformersConfig = { ...DEFAULT_CONFIG, ...config };
    const entityRepo = new EntityRepository(db);

    this.pipelineManager = new TransformersPipelineManager(
      mergedConfig,
      isolated
    );
    this.embeddingService = new EmbeddingService(
      this.pipelineManager,
      entityRepo
    );
    this.textGenerationService = new TextGenerationService(
      this.pipelineManager
    );
    this.entityExtractionService = new EntityExtractionService(
      this.textGenerationService
    );
    this.senderClassificationService = new SenderClassificationService(
      this.textGenerationService
    );
    this.duplicationAnalysisService = new DuplicationAnalysisService(
      this.textGenerationService
    );
  }

  protected async initializeService(): Promise<void> {
    await this.pipelineManager.ensureReady();
    this.initialized = this.pipelineManager.isInitialized();
  }

  downloadTextModel(
    onProgress?: (event: DownloadProgressEvent) => void
  ): Promise<ServiceResult<{ modelId: string }>> {
    return this.pipelineManager.downloadTextModel(onProgress);
  }

  generateEmbedding(text: string): Promise<ServiceResult<EmbeddingResult>> {
    return this.embeddingService.generateEmbedding(text);
  }

  generateBatchEmbeddings(
    texts: string[]
  ): Promise<ServiceResult<EmbeddingResult[]>> {
    return this.embeddingService.generateBatchEmbeddings(texts);
  }

  generateText(
    prompt: string,
    options: TextGenerationOptions = {}
  ): Promise<ServiceResult<string>> {
    return this.textGenerationService.generateText(prompt, options);
  }

  /**
   * Multi-message chat generation on the local Gemma path (Story 51.2).
   * Narrow facade delegate so `TransformersProvider.chat()` never reaches
   * into sub-service privates.
   */
  generateChat(
    messages: Message[],
    options: TextGenerationOptions = {}
  ): Promise<ServiceResult<string>> {
    return this.textGenerationService.generateChat(messages, options);
  }

  extractEntitiesWithLLM(
    text: string,
    entityTypes?: string[]
  ): Promise<ServiceResult<any[]>> {
    return this.entityExtractionService.extractEntitiesWithLLM(
      text,
      entityTypes
    );
  }

  classifySenderWithLLM(input: {
    email: string;
    displayName?: string;
    headers?: Record<string, string>;
  }) {
    return this.senderClassificationService.classifySenderWithLLM(input);
  }

  generateEntityEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingResult>> {
    return this.embeddingService.generateEntityEmbedding(entity);
  }

  analyzeForDuplication(entity1Text: string, entity2Text: string) {
    return this.duplicationAnalysisService.analyzeForDuplication(
      entity1Text,
      entity2Text
    );
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        await this.pipelineManager.ensureReady();
      },
      {
        service: this.serviceName,
        operation: 'ensureInitialized',
      }
    );
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }

  async cleanup(): Promise<void> {
    this.pipelineManager.cleanup();
    this.initialized = false;
  }
}
