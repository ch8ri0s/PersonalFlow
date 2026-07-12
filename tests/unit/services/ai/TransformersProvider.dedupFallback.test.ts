// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.4 review follow-up (AC5/AC6): a typed dedup validation failure
 * from the local LLM path must route through TransformersProvider's
 * embedding-cosine fallback — the safety net the story relies on. The guard
 * exists in code (`!result.success || !result.data`); this pins it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { createMockDatabase } from '../../../helpers/mockDatabase';

vi.mock('@huggingface/transformers', () => ({
  pipeline: vi.fn(),
  env: { cacheDir: '', allowLocalModels: false },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

describe('TransformersProvider dedup embedding fallback (Story 51.4)', () => {
  let provider: TransformersProvider;
  let mockTextPipeline: ReturnType<typeof vi.fn>;
  let mockEmbeddingPipeline: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    mockTextPipeline = vi.fn();
    mockEmbeddingPipeline = vi
      .fn()
      .mockResolvedValue({ data: new Float32Array(384).fill(0.5) });
    const { pipeline } = await import('@huggingface/transformers');
    (pipeline as any).mockImplementation((task: string) => {
      if (task === 'text-generation') return Promise.resolve(mockTextPipeline);
      if (task === 'feature-extraction')
        return Promise.resolve(mockEmbeddingPipeline);
      return Promise.resolve(vi.fn());
    });
    provider = new TransformersProvider(
      createMockDatabase() as unknown as IDatabaseAccess
    );
    await provider.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('routes a typed dedup validation failure to the embedding-cosine fallback', async () => {
    // Both LLM attempts return garbage → typed dedup_validation_failed.
    mockTextPipeline.mockResolvedValue([
      { generated_text: [{ role: 'assistant', content: 'not json at all' }] },
    ]);

    const analysis = await provider.analyzeForDuplication(
      'Contact: Sarah Chen, Company: Stripe',
      'Contact: Sarah Chen, Email: sarah@stripe.com'
    );

    expect(mockTextPipeline).toHaveBeenCalledTimes(2); // one retry, then typed failure
    expect(analysis.method).toBe('transformers-embeddings');
    expect(typeof analysis.isDuplicate).toBe('boolean');
    expect(analysis.confidence).toBeGreaterThanOrEqual(0);
    expect(mockEmbeddingPipeline).toHaveBeenCalled();
  });
});
