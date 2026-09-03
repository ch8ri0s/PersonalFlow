// SPDX-License-Identifier: EUPL-1.2
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHuggingFaceInferencePipelines,
  loadHuggingFaceFactory,
} from '../huggingFacePipelines';

const env = {
  cacheDir: '',
  allowLocalModels: false,
};
const pipeline = vi.fn();

vi.mock('@huggingface/transformers', () => ({
  pipeline: (...args: unknown[]) => pipeline(...args),
  env,
}));

describe('createHuggingFaceInferencePipelines', () => {
  beforeEach(() => {
    env.cacheDir = '';
    env.allowLocalModels = false;
    pipeline.mockReset();
  });

  it('lazy-loads the embedding pipeline and returns output.data', async () => {
    const embedFn = vi
      .fn()
      .mockResolvedValue({ data: new Float32Array([3, 4]) });
    const factory = vi.fn().mockResolvedValue(embedFn);
    const loadFactory = vi.fn().mockResolvedValue(factory);
    const pipelines = createHuggingFaceInferencePipelines(
      {
        modelsPath: '/models',
        embeddingModel: 'embed-model',
        textModel: 'text-model',
      },
      loadFactory
    );

    const result = await pipelines.embed('hello', {
      pooling: 'mean',
      normalize: true,
    });

    expect(loadFactory).toHaveBeenCalledWith('/models');
    expect(factory).toHaveBeenCalledWith('feature-extraction', 'embed-model', {
      dtype: 'q8',
    });
    expect(embedFn).toHaveBeenCalledWith('hello', {
      pooling: 'mean',
      normalize: true,
    });
    expect(result.data).toEqual(new Float32Array([3, 4]));
  });

  it('warmupText loads the text pipeline without generating', async () => {
    const textFn = vi.fn();
    const factory = vi.fn().mockResolvedValue(textFn);
    const pipelines = createHuggingFaceInferencePipelines(
      {
        embeddingModel: 'embed-model',
        textModel: 'text-model',
      },
      async () => factory
    );

    await pipelines.warmupText();

    expect(factory).toHaveBeenCalledWith('text-generation', 'text-model', {
      dtype: 'q4',
      revision: 'main',
      cache_dir: undefined,
    });
    expect(textFn).not.toHaveBeenCalled();
  });

  it('generate uses the text pipeline and reuses it after warmup', async () => {
    const textFn = vi.fn().mockResolvedValue([{ generated_text: 'hi' }]);
    const factory = vi.fn().mockResolvedValue(textFn);
    const pipelines = createHuggingFaceInferencePipelines(
      {
        modelsPath: '/models',
        embeddingModel: 'embed-model',
        textModel: 'text-model',
      },
      async () => factory
    );

    await pipelines.warmupText();
    const messages = [{ role: 'user', content: 'hi' }];
    const options = { max_new_tokens: 2 };
    await expect(pipelines.generate(messages, options)).resolves.toEqual([
      { generated_text: 'hi' },
    ]);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(textFn).toHaveBeenCalledWith(messages, options);
  });

  it('throws when the embedding pipeline returns no data', async () => {
    const embedFn = vi.fn().mockResolvedValue({});
    const factory = vi.fn().mockResolvedValue(embedFn);
    const pipelines = createHuggingFaceInferencePipelines(
      {
        embeddingModel: 'embed-model',
        textModel: 'text-model',
      },
      async () => factory
    );

    await expect(
      pipelines.embed('hello', { pooling: 'mean', normalize: true })
    ).rejects.toThrow(/no data/);
  });

  it('loadHuggingFaceFactory configures the cache directory when provided', async () => {
    const factory = await loadHuggingFaceFactory('/models');
    expect(env.cacheDir).toBe('/models');
    expect(env.allowLocalModels).toBe(true);
    expect(typeof factory).toBe('function');
    await factory('feature-extraction', 'm', {});
    expect(pipeline).toHaveBeenCalledWith('feature-extraction', 'm', {});
  });
});
