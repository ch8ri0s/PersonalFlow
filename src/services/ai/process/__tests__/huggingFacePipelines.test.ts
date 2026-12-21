// SPDX-License-Identifier: EUPL-1.2
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHuggingFaceInferencePipelines,
  LOCAL_GENERATION_RETIRED,
  loadHuggingFaceFactory,
} from '../huggingFacePipelines';
import { handleAIProcessRequest } from '../handleAIProcessRequest';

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

  it('warmupText and generate reject without building any pipeline (Story 91.3)', async () => {
    const factory = vi.fn();
    const loadFactory = vi.fn().mockResolvedValue(factory);
    const pipelines = createHuggingFaceInferencePipelines(
      { modelsPath: '/models', embeddingModel: 'embed-model' },
      loadFactory
    );

    await expect(pipelines.warmupText()).rejects.toThrow(
      LOCAL_GENERATION_RETIRED
    );
    await expect(
      pipelines.generate([{ role: 'user', content: 'hi' }], {})
    ).rejects.toThrow(LOCAL_GENERATION_RETIRED);
    expect(loadFactory).not.toHaveBeenCalled();
    expect(factory).not.toHaveBeenCalled();
  });

  it('answers generate/warmup-text with an error and keeps serving embeddings', async () => {
    const embedFn = vi.fn().mockResolvedValue({ data: new Float32Array([1]) });
    const factory = vi.fn().mockResolvedValue(embedFn);
    const pipelines = createHuggingFaceInferencePipelines(
      { modelsPath: '/models', embeddingModel: 'embed-model' },
      async () => factory
    );

    const generated = await handleAIProcessRequest(
      {
        id: 'g1',
        type: 'generate',
        payload: { messages: [{ role: 'user', content: 'hi' }], options: {} },
      },
      pipelines
    );
    const warmed = await handleAIProcessRequest(
      { id: 'w1', type: 'warmup-text' },
      pipelines
    );
    const embedded = await handleAIProcessRequest(
      {
        id: 'e1',
        type: 'embed',
        payload: { input: 'hello', pooling: 'mean', normalize: true },
      },
      pipelines
    );

    expect(generated).toEqual({
      id: 'g1',
      success: false,
      error: LOCAL_GENERATION_RETIRED,
    });
    expect(warmed).toEqual({
      id: 'w1',
      success: false,
      error: LOCAL_GENERATION_RETIRED,
    });
    expect(embedded).toEqual({
      id: 'e1',
      success: true,
      result: { data: new Float32Array([1]) },
    });
    // The pipeline factory only ever sees the embeddings task.
    expect(factory.mock.calls.length).toBeGreaterThan(0);
    for (const call of factory.mock.calls) {
      expect(call[0]).toBe('feature-extraction');
    }
  });

  it('throws when the embedding pipeline returns no data', async () => {
    const embedFn = vi.fn().mockResolvedValue({});
    const factory = vi.fn().mockResolvedValue(embedFn);
    const pipelines = createHuggingFaceInferencePipelines(
      {
        embeddingModel: 'embed-model',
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
