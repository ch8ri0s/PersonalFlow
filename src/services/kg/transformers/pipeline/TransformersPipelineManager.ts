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
  private embeddingPipeline: any = null;
  private textGenerationPipeline: any = null;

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

  async ensureReady(): Promise<void> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return;
    }
    if (this.initialized && this.pipeline) return;
    await this.loadInProcessFactory();
  }

  async getEmbeddingPipeline(): Promise<any> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return this.callIsolatedEmbed;
    }
    await this.ensureReady();
    if (!this.embeddingPipeline) {
      this.embeddingPipeline = await this.pipeline(
        'feature-extraction',
        this.config.embeddingModel,
        { dtype: 'q8' }
      );
    }
    return this.embeddingPipeline;
  }

  async getTextGenerationPipeline(): Promise<any> {
    if (this.isolated?.isAvailable()) {
      this.initialized = true;
      return this.callIsolatedGenerate;
    }
    await this.ensureReady();
    if (!this.textGenerationPipeline) {
      this.textGenerationPipeline = await this.createTextPipeline();
    }
    return this.textGenerationPipeline;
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
        if (!this.textGenerationPipeline) {
          this.textGenerationPipeline =
            await this.createTextPipeline(onProgress);
        }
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
    this.textGenerationPipeline = null;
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
    return this.pipeline('text-generation', this.config.textModel, {
      dtype: 'q4',
      revision: 'main',
      cache_dir: this.config.modelsPath,
      ...(onProgress ? { progress_callback: onProgress } : {}),
    });
  }
}
