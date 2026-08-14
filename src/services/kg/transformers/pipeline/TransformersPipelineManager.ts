// SPDX-License-Identifier: EUPL-1.2
/**
 * Owns the @huggingface/transformers pipeline factory and the two lazily
 * constructed pipelines (feature-extraction for embeddings, text-generation
 * for LLM prompts). All other transformers/* sub-services consume pipelines
 * through this manager — they never call the `pipeline()` factory directly.
 *
 * Initialization is intentionally idempotent and uses a small private flag;
 * the outer `TransformersFacade` exposes the BaseService initialize() guard
 * for race-safe public access.
 */
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import { safeExecute } from '../../../../utils/modernErrorHandling';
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

  constructor(private readonly config: TransformersConfig) {}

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
    if (this.initialized) return;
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

  async getEmbeddingPipeline(): Promise<any> {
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
    await this.ensureReady();
    if (!this.textGenerationPipeline) {
      this.textGenerationPipeline = await this.pipeline(
        'text-generation',
        this.config.textModel,
        {
          dtype: 'q4',
          revision: 'main',
          cache_dir: this.config.modelsPath,
        }
      );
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
        await this.ensureReady();
        if (!this.textGenerationPipeline) {
          this.textGenerationPipeline = await this.pipeline(
            'text-generation',
            this.config.textModel,
            {
              dtype: 'q4',
              revision: 'main',
              cache_dir: this.config.modelsPath,
              progress_callback: onProgress,
            }
          );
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
}
