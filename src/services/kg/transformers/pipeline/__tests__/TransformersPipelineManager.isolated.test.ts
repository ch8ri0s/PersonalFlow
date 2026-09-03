// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it, vi } from 'vitest';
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

describe('TransformersPipelineManager isolated inference', () => {
  it('does not import huggingface when isolated inference is available', async () => {
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn().mockResolvedValue({ data: new Float32Array([0.5, 0.25]) }),
      generate: vi.fn(),
      warmupText: vi.fn().mockResolvedValue(undefined),
    };
    const manager = new TransformersPipelineManager(BASE_CONFIG, isolated);
    const hf = await import('@huggingface/transformers');
    const pipeline = await manager.getEmbeddingPipeline();
    const output = await pipeline('hello', {
      pooling: 'mean',
      normalize: true,
    });

    expect(hf.pipeline).not.toHaveBeenCalled();

    expect(isolated.embed).toHaveBeenCalledWith({
      input: 'hello',
      pooling: 'mean',
      normalize: true,
    });
    expect(output.data).toBeInstanceOf(Float32Array);
    expect(manager.isInitialized()).toBe(true);
  });

  it('routes text generation through isolated inference when available', async () => {
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn(),
      generate: vi.fn().mockResolvedValue([{ generated_text: 'ok' }]),
      warmupText: vi.fn(),
    };
    const manager = new TransformersPipelineManager(BASE_CONFIG, isolated);
    const pipeline = await manager.getTextGenerationPipeline();
    const messages = [{ role: 'user', content: 'hi' }];
    const options = { max_new_tokens: 8 };
    await expect(pipeline(messages, options)).resolves.toEqual([
      { generated_text: 'ok' },
    ]);
    expect(isolated.generate).toHaveBeenCalledWith({ messages, options });
  });

  it('falls back to in-process pipelines when isolated inference is down', async () => {
    const huggingface = await import('@huggingface/transformers');
    const embeddingFn = vi
      .fn()
      .mockResolvedValue({ data: new Float32Array([1]) });
    (
      huggingface.pipeline as unknown as ReturnType<typeof vi.fn>
    ).mockResolvedValue(embeddingFn);

    const isolated: IsolatedInferenceClient = {
      isAvailable: () => false,
      embed: vi.fn(),
      generate: vi.fn(),
      warmupText: vi.fn(),
    };
    const manager = new TransformersPipelineManager(BASE_CONFIG, isolated);
    const pipeline = await manager.getEmbeddingPipeline();
    expect(huggingface.pipeline).toHaveBeenCalled();
    await pipeline('hello', { pooling: 'mean', normalize: true });
    expect(embeddingFn).toHaveBeenCalled();
    expect(isolated.embed).not.toHaveBeenCalled();
  });

  it('marks ready without loading huggingface when isolated inference is up', async () => {
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn(),
      generate: vi.fn(),
      warmupText: vi.fn(),
    };
    const manager = new TransformersPipelineManager(BASE_CONFIG, isolated);
    const hf = await import('@huggingface/transformers');

    await manager.ensureReady();

    expect(manager.isInitialized()).toBe(true);
    expect(hf.pipeline).not.toHaveBeenCalled();
  });

  it('downloadTextModel warms the isolated text pipeline', async () => {
    const onProgress = vi.fn();
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn(),
      generate: vi.fn(),
      warmupText: vi.fn().mockResolvedValue(undefined),
    };
    const manager = new TransformersPipelineManager(BASE_CONFIG, isolated);

    const result = await manager.downloadTextModel(onProgress);

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ modelId: BASE_CONFIG.textModel });
    expect(isolated.warmupText).toHaveBeenCalledOnce();
    expect(onProgress).toHaveBeenCalledWith({ status: 'ready' });
  });
});
