/**
 * TransformersFacade.isEmbeddingModelPresent — Story 91.3.
 *
 * The facade delegates to the pipeline manager's on-disk check, which never
 * downloads. With model caching off there is no cache directory to inspect,
 * so the manager reports the model as present (the loader would fetch it).
 */
import { describe, it, expect, vi } from 'vitest';
import { TransformersFacade } from '../../../../../src/services/kg/transformers/TransformersFacade';
import { TransformersPipelineManager } from '../../../../../src/services/kg/transformers/pipeline/TransformersPipelineManager';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function makeDb(): IDatabaseAccess {
  return {
    prepare: vi.fn(() => ({
      run: vi.fn(),
      get: vi.fn(),
      all: vi.fn(() => []),
    })),
    exec: vi.fn(),
  } as unknown as IDatabaseAccess;
}

describe('TransformersFacade.isEmbeddingModelPresent (Story 91.3)', () => {
  it('returns what the pipeline manager reports', () => {
    const spy = vi
      .spyOn(TransformersPipelineManager.prototype, 'isEmbeddingModelPresent')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const facade = new TransformersFacade(makeDb(), { cacheModels: false });

    expect(facade.isEmbeddingModelPresent()).toBe(false);
    expect(facade.isEmbeddingModelPresent()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
