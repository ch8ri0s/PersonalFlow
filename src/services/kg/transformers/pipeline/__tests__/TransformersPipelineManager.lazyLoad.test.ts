// SPDX-License-Identifier: EUPL-1.2
/**
 * Cold-start guard (Phase 2 / PERF): `ensureReady()` is what
 * `TransformersService.initialize()` awaits during boot. It may import the
 * runtime, but it must never build a pipeline — that is the model-weight load
 * (hundreds of MB for the text model) and it has to stay lazy, paid on the
 * first embed/generate or by the explicit download flow, never on startup.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransformersPipelineManager } from '../TransformersPipelineManager';
import type { IsolatedInferenceClient } from '../../../../ai/process/protocol';

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: {
    cacheDir: '',
    allowLocalModels: false,
  },
}));

const BASE_CONFIG = {
  useLocalModels: true,
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',
  textModel: 'onnx-community/gemma-3-1b-it-ONNX',
  cacheModels: true,
  modelsPath: './test-models',
};

const downIsolated: IsolatedInferenceClient = {
  isAvailable: () => false,
  embed: vi.fn(),
  generate: vi.fn(),
  warmupText: vi.fn(),
};

describe('TransformersPipelineManager lazy model loading', () => {
  beforeEach(async () => {
    const hf = await import('@huggingface/transformers');
    (hf.pipeline as unknown as ReturnType<typeof vi.fn>).mockReset();
  });

  it('ensureReady() in the in-process fallback imports the runtime but builds no pipeline', async () => {
    const hf = await import('@huggingface/transformers');
    const manager = new TransformersPipelineManager(BASE_CONFIG, downIsolated);

    await manager.ensureReady();

    expect(manager.isInitialized()).toBe(true);
    expect(hf.pipeline).not.toHaveBeenCalled();
  });

  it('ensureReady() without an isolated client behaves the same', async () => {
    const hf = await import('@huggingface/transformers');
    const manager = new TransformersPipelineManager(BASE_CONFIG);

    await manager.ensureReady();

    expect(manager.isInitialized()).toBe(true);
    expect(hf.pipeline).not.toHaveBeenCalled();
  });

  it('builds each pipeline once, on first use only', async () => {
    const hf = await import('@huggingface/transformers');
    const embedFn = vi.fn().mockResolvedValue({ data: new Float32Array([1]) });
    const genFn = vi.fn().mockResolvedValue([{ generated_text: 'ok' }]);
    (hf.pipeline as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      (task: string) =>
        Promise.resolve(task === 'feature-extraction' ? embedFn : genFn)
    );
    const manager = new TransformersPipelineManager(BASE_CONFIG, downIsolated);
    await manager.ensureReady();
    expect(hf.pipeline).not.toHaveBeenCalled();

    await manager.getEmbeddingPipeline();
    await manager.getEmbeddingPipeline();
    expect(hf.pipeline).toHaveBeenCalledTimes(1);
    expect(hf.pipeline).toHaveBeenCalledWith(
      'feature-extraction',
      BASE_CONFIG.embeddingModel,
      expect.objectContaining({ dtype: 'q8' })
    );

    await manager.getTextGenerationPipeline();
    await manager.getTextGenerationPipeline();
    expect(hf.pipeline).toHaveBeenCalledTimes(2);
    expect(hf.pipeline).toHaveBeenLastCalledWith(
      'text-generation',
      BASE_CONFIG.textModel,
      expect.objectContaining({ dtype: 'q4' })
    );
  });
});
