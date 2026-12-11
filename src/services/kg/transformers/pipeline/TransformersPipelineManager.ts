// SPDX-License-Identifier: EUPL-1.2
/**
 * Owns the @huggingface/transformers pipeline factory and the two lazily
 * constructed pipelines (feature-extraction for embeddings, text-generation
 * for LLM prompts). All other transformers/* sub-services consume pipelines
 * through this manager — they never call the `pipeline()` factory directly.
 *
 * When an IsolatedInferenceClient is healthy, pipelines are RPC callables
 * with the same signatures so EmbeddingService / TextGenerationService stay
 * unchanged. Hugging Face is not imported on that path (AD-14).
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { IsolatedInferenceClient } from '../../../ai/process/protocol';
import type { TransformersConfig } from '../TransformersFacade.types';

const SERVICE_NAME = 'TransformersService';

export interface DownloadProgressEvent {
  status: string;
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

export class TransformersPipelineManager {
  private initialized = false;
  private pipeline: any = null;
  private factoryLoadPromise: Promise<void> | null = null;
  private embeddingPipeline: any = null;
  private embeddingPipelinePromise: Promise<any> | null = null;
  private textGenerationPipeline: any = null;
  private textGenerationPipelinePromise: Promise<any> | null = null;

  constructor(
    private readonly config: TransformersConfig,
    private readonly isolated?: IsolatedInferenceClient
  ) {}

  isInitialized(): boolean {
    return this.initialized;
  }

  getEmbeddingModelId(): string {
    return this.config.embeddingModel!;
  }

  getTextModelId(): string {
    return this.config.textModel!;
  }

  /**
   * Story 91.3 (FR-L21): is the embeddings model on disk? True when the q8
   * weights (`onnx/model_quantized.onnx`) and `tokenizer.json` exist under
   * `<modelsPath>/<embeddingModel>/` — the Transformers.js file cache writes
   * them atomically, so presence means complete.
   *
   * Decided by file presence only: it never calls `embed()`, which would
   * start a download. Without a configured cache directory (`cacheModels`
   * and `modelsPath`, the same condition `loadInProcessFactory` uses to point
   * the cache) the location is unknown, so readiness is assumed.
   */
  isEmbeddingModelPresent(): boolean {
    const { modelsPath, embeddingModel, cacheModels } = this.config;
    if (!cacheModels || !modelsPath || !embeddingModel) return true;
    const modelDir = path.join(modelsPath, embeddingModel);
    return (
      existsSync(path.join(modelDir, 'onnx', 'model_quantized.onnx')) &&
      existsSync(path.join(modelDir, 'tokenizer.json'))
    );
  }

  async ensureReady(): Promise<void> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return;
    }
    if (this.initialized && this.pipeline) return;
    this.factoryLoadPromise ??= this.loadInProcessFactory();
    try {
      await this.factoryLoadPromise;
    } finally {
      this.factoryLoadPromise = null;
    }
  }

  async getEmbeddingPipeline(): Promise<any> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return this.callIsolatedEmbed;
    }
    await this.ensureReady();
    if (this.embeddingPipeline) return this.embeddingPipeline;
    this.embeddingPipelinePromise ??= this.pipeline(
      'feature-extraction',
      this.config.embeddingModel,
      { dtype: 'q8' }
    );
    try {
      this.embeddingPipeline = await this.embeddingPipelinePromise;
      return this.embeddingPipeline;
    } finally {
      this.embeddingPipelinePromise = null;
    }
  }

  async getTextGenerationPipeline(): Promise<any> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return this.callIsolatedGenerate;
    }
    await this.ensureReady();
    return this.ensureTextGenerationPipeline();
  }

  /**
   * Download (or re-verify) the text-generation model files. Builds the text
   * pipeline once with a progress_callback so first-use latency can be paid up
   * front and visualized by the UI. Safe to call when the model is already
   * cached — Transformers.js returns immediately.
   */
  async downloadTextModel(
    onProgress?: (event: DownloadProgressEvent) => void
  ): Promise<ServiceResult<{ modelId: string }>> {
    return safeExecute(
      async () => {
        if (this.isolated?.isAvailable()) {
          await this.isolated.warmupText();
          onProgress?.({ status: 'ready' });
          return { modelId: this.config.textModel! };
        }
        await this.ensureReady();
        await this.ensureTextGenerationPipeline(onProgress);
        onProgress?.({ status: 'ready' });
        return { modelId: this.config.textModel! };
      },
      {
        service: SERVICE_NAME,
        operation: 'downloadTextModel',
      }
    );
  }

  cleanup(): void {
    this.embeddingPipeline = null;
    this.embeddingPipelinePromise = null;
    this.textGenerationPipeline = null;
    this.textGenerationPipelinePromise = null;
    this.factoryLoadPromise = null;
    this.initialized = false;
  }

  private readonly callIsolatedEmbed = (
    input: string | string[],
    options: { pooling: 'mean'; normalize: boolean }
  ): Promise<{ data: Float32Array }> => {
    if (!this.isolated) {
      return Promise.reject(new Error('Isolated inference is not configured'));
    }
    return this.isolated.embed({
      input,
      pooling: options.pooling,
      normalize: options.normalize,
    });
  };

  private readonly callIsolatedGenerate = (
    messages: unknown,
    options: Record<string, unknown>
  ): Promise<unknown> => {
    if (!this.isolated) {
      return Promise.reject(new Error('Isolated inference is not configured'));
    }
    return this.isolated.generate({ messages, options });
  };

  private async loadInProcessFactory(): Promise<void> {
    try {
      const { pipeline, env } = await import('@huggingface/transformers');
      this.pipeline = pipeline;
      if (this.config.cacheModels && this.config.modelsPath) {
        env.cacheDir = this.config.modelsPath;
        env.allowLocalModels = true;
      }
      this.initialized = true;
      const logger = (await import('../../../../utils/logger')).logger;
      logger.info('TransformersService initialized successfully');
    } catch (error) {
      const logger = (await import('../../../../utils/logger')).logger;
      logger.error('Failed to initialize TransformersService:', error as Error);
      throw error;
    }
  }

  private createTextPipeline(
    onProgress?: (event: DownloadProgressEvent) => void
  ) {
    // eslint-disable-next-line no-restricted-syntax -- AD-29: bundled generation kept unreachable until Epic 94 / Story 91.6 retire it (DW-1250)
    return this.pipeline('text-generation', this.config.textModel, {
      dtype: 'q4',
      revision: 'main',
      cache_dir: this.config.modelsPath,
      ...(onProgress ? { progress_callback: onProgress } : {}),
    });
  }

  private async ensureTextGenerationPipeline(
    onProgress?: (event: DownloadProgressEvent) => void
  ): Promise<any> {
    if (this.textGenerationPipeline) return this.textGenerationPipeline;
    this.textGenerationPipelinePromise ??= this.createTextPipeline(onProgress);
    try {
      this.textGenerationPipeline = await this.textGenerationPipelinePromise;
      return this.textGenerationPipeline;
    } finally {
      this.textGenerationPipelinePromise = null;
    }
  }
}
