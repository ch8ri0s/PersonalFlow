// SPDX-License-Identifier: EUPL-1.2
/**
 * Hugging Face pipelines for the AI utilityProcess. This module must not
 * import electron, the logger (electron-log pulls `app`), or SQLite.
 *
 * Story 91.3 (AD-29): the child keeps only the embeddings pipeline. Text
 * generation runs on Ollama through the generation port in main, so
 * `generate` / `warmupText` reject with {@link LOCAL_GENERATION_RETIRED} and
 * never build a generation pipeline. The request handler turns the rejection
 * into an error response; the serial queue survives it.
 */
import type { InferencePipelines } from './handleAIProcessRequest';

export interface HuggingFacePipelineConfig {
  modelsPath?: string;
  embeddingModel: string;
}

/** Error message for generation requests sent to the child (Story 91.3). */
export const LOCAL_GENERATION_RETIRED =
  'Local generation is retired: text generation runs on Ollama (AD-29)';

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

  const factory = (): Promise<PipelineFactory> => {
    factoryPromise ??= loadFactory(config.modelsPath);
    return factoryPromise;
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
    generate() {
      return Promise.reject(new Error(LOCAL_GENERATION_RETIRED));
    },
    warmupText() {
      return Promise.reject(new Error(LOCAL_GENERATION_RETIRED));
    },
  };
}
