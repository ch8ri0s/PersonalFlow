// SPDX-License-Identifier: EUPL-1.2
/**
 * Hugging Face pipelines for the AI utilityProcess. This module must not
 * import electron, the logger (electron-log pulls `app`), or SQLite.
 */
import type { InferencePipelines } from './handleAIProcessRequest';

export interface HuggingFacePipelineConfig {
  modelsPath?: string;
  embeddingModel: string;
  textModel: string;
}

type PipelineFn = (
  input: unknown,
  options?: object
) => Promise<{ data?: Float32Array | number[] } & Record<string, unknown>>;

type PipelineFactory = (
  task: string,
  model: string,
  options: Record<string, unknown>
) => Promise<PipelineFn>;

export async function loadHuggingFaceFactory(
  modelsPath?: string
): Promise<PipelineFactory> {
  const { pipeline, env } = await import('@huggingface/transformers');
  if (modelsPath) {
    env.cacheDir = modelsPath;
    env.allowLocalModels = true;
  }
  return pipeline as PipelineFactory;
}

export function createHuggingFaceInferencePipelines(
  config: HuggingFacePipelineConfig,
  loadFactory: (
    modelsPath?: string
  ) => Promise<PipelineFactory> = loadHuggingFaceFactory
): InferencePipelines {
  let factoryPromise: Promise<PipelineFactory> | null = null;
  let embeddingPipeline: PipelineFn | null = null;
  let textPipeline: PipelineFn | null = null;

  const factory = (): Promise<PipelineFactory> => {
    factoryPromise ??= loadFactory(config.modelsPath);
    return factoryPromise;
  };

  const ensureTextPipeline = async () => {
    if (!textPipeline) {
      const pipeline = await factory();
      textPipeline = await pipeline('text-generation', config.textModel, {
        dtype: 'q4',
        revision: 'main',
        cache_dir: config.modelsPath,
      });
    }
    return textPipeline;
  };

  return {
    async embed(input, options) {
      if (!embeddingPipeline) {
        const pipeline = await factory();
        embeddingPipeline = await pipeline(
          'feature-extraction',
          config.embeddingModel,
          { dtype: 'q8' }
        );
      }
      const output = await embeddingPipeline(input, options);
      if (!output.data) {
        throw new Error('Embedding pipeline returned no data');
      }
      return { data: output.data };
    },
    async generate(messages, options) {
      const pipeline = await ensureTextPipeline();
      return pipeline(messages, options);
    },
    async warmupText() {
      await ensureTextPipeline();
    },
  };
}
