// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it, vi } from 'vitest';
import { createHuggingFaceInferencePipelines } from '../huggingFacePipelines';

describe('createHuggingFaceInferencePipelines', () => {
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
});
