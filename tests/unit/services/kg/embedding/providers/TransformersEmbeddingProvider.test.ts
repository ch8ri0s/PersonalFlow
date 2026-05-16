// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { TransformersEmbeddingProvider } from '../../../../../../src/services/kg/embedding/providers/TransformersEmbeddingProvider';
import type { TransformersService } from '../../../../../../src/services/kg/TransformersService';
import type { ServiceResult } from '../../../../../../src/types/services';

interface EmbeddingResultLike {
  embedding: Float32Array;
  model: string;
  dimensions: number;
}

function makeMockTransformers(
  embed: ServiceResult<EmbeddingResultLike>
): TransformersService {
  return {
    generateEmbedding: vi.fn(async () => embed),
  } as unknown as TransformersService;
}

describe('TransformersEmbeddingProvider', () => {
  it('reports default modelId, modelVersion, and dimensions', () => {
    const mock = makeMockTransformers({
      success: true,
      data: { embedding: new Float32Array(384), model: 'm', dimensions: 384 },
    });
    const provider = new TransformersEmbeddingProvider(mock);

    expect(provider.modelId).toBe('Xenova/all-MiniLM-L6-v2');
    expect(provider.modelVersion).toBe('1.0.0');
    expect(provider.dimensions).toBe(384);
  });

  it('honors constructor config overrides for modelId/modelVersion/dimensions', () => {
    const mock = makeMockTransformers({
      success: true,
      data: { embedding: new Float32Array(768), model: 'x', dimensions: 768 },
    });
    const provider = new TransformersEmbeddingProvider(mock, {
      modelId: 'custom/model',
      modelVersion: '2.5.0',
      dimensions: 768,
    });

    expect(provider.modelId).toBe('custom/model');
    expect(provider.modelVersion).toBe('2.5.0');
    expect(provider.dimensions).toBe(768);
  });

  it('isAvailable() returns true when the underlying transformers service is provided', () => {
    const mock = makeMockTransformers({
      success: true,
      data: { embedding: new Float32Array(1), model: 'm', dimensions: 1 },
    });
    const provider = new TransformersEmbeddingProvider(mock);

    expect(provider.isAvailable()).toBe(true);
  });

  it('generateEmbedding delegates to the wrapped service and unwraps the Float32Array', async () => {
    const expected = new Float32Array([0.1, 0.2, 0.3]);
    const mock = makeMockTransformers({
      success: true,
      data: { embedding: expected, model: 'm', dimensions: 3 },
    });
    const provider = new TransformersEmbeddingProvider(mock);

    const result = await provider.generateEmbedding('hello world');

    expect(result).toBe(expected);
    expect(mock.generateEmbedding).toHaveBeenCalledWith('hello world');
  });

  it('generateEmbedding throws when the wrapped service returns success: false', async () => {
    const mock = makeMockTransformers({
      success: false,
      error: 'model not loaded',
    });
    const provider = new TransformersEmbeddingProvider(mock);

    await expect(provider.generateEmbedding('text')).rejects.toThrow(
      /TransformersEmbeddingProvider\.generateEmbedding failed: model not loaded/
    );
  });

  it('generateEmbedding throws when the wrapped service returns no data', async () => {
    const mock = makeMockTransformers({ success: true });
    const provider = new TransformersEmbeddingProvider(mock);

    await expect(provider.generateEmbedding('text')).rejects.toThrow(
      /TransformersEmbeddingProvider\.generateEmbedding failed: no data/
    );
  });
});
