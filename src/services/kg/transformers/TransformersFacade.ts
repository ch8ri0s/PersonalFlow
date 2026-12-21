// SPDX-License-Identifier: EUPL-1.2
/**
 * Public facade for the Transformers.js wrapper. Composes the pipeline
 * manager, embedding and text-generation sub-services and delegates each
 * public method to the right one.
 *
 * Story 91.1 (AD-29): LLM entity extraction, sender classification and
 * duplication analysis no longer run here — they generate on Ollama through
 * `AIProviderManager` (the generation port). The bundled text pipeline code
 * stays but is unreachable since Story 91.3 (no download entry point, the
 * AD-14 child refuses generation); Epic 94 deletes the model files.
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
// eslint-disable-next-line no-restricted-syntax -- AD-29: bundled generation kept unreachable until Epic 94 / Story 91.6 retire it (DW-1250)
import { TextGenerationService } from './text/TextGenerationService';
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

  /**
   * Story 91.3: true when the embeddings model is on disk (file presence,
   * never an `embed()` call). See
   * `TransformersPipelineManager.isEmbeddingModelPresent`.
   */
  isEmbeddingModelPresent(): boolean {
    return this.pipelineManager.isEmbeddingModelPresent();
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

  generateEntityEmbedding(
    entity: Entity
  ): Promise<ServiceResult<EmbeddingResult>> {
    return this.embeddingService.generateEntityEmbedding(entity);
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
