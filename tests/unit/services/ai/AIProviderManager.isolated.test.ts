// SPDX-License-Identifier: EUPL-1.2
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import type { IsolatedInferenceClient } from '../../../../src/services/ai/process/protocol';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import type { DatabaseService } from '../../../../src/types/services';

vi.mock('../../../../src/services/ai/TransformersProvider', () => {
  const TransformersProvider = vi.fn(
    class MockTransformersProvider {
      name = 'transformers';
      isAvailable = vi.fn().mockResolvedValue(true);
      initialize = vi.fn().mockResolvedValue(undefined);
      generateEmbedding = vi.fn();
      extractEntities = vi.fn();
      analyzeForDuplication = vi.fn();
      getModelInfo = vi.fn().mockResolvedValue({
        name: 'transformers',
        available: true,
        embeddingModel: 'test',
        embeddingDimensions: 384,
      });
      cleanup = vi.fn().mockResolvedValue(undefined);
      canChat = vi.fn().mockReturnValue(false);
    }
  );
  return { TransformersProvider };
});

vi.mock('../../../../src/services/ai/OllamaProvider', () => {
  const OllamaProvider = vi.fn(
    class MockOllamaProvider {
      name = 'ollama';
      isAvailable = vi.fn().mockResolvedValue(false);
      initialize = vi.fn().mockResolvedValue(undefined);
      generateEmbedding = vi.fn();
      extractEntities = vi.fn();
      analyzeForDuplication = vi.fn();
      getModelInfo = vi.fn().mockResolvedValue({
        name: 'ollama',
        available: false,
      });
      cleanup = vi.fn().mockResolvedValue(undefined);
    }
  );
  return { OllamaProvider };
});

vi.mock(
  '../../../../src/services/ai/helpers/AIProviderHelpers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../src/services/ai/helpers/AIProviderHelpers')
      >();
    return {
      ...actual,
      initializeProviders: vi.fn().mockResolvedValue(undefined),
    };
  }
);

const mockDb = {
  run: vi.fn(),
  get: vi.fn(),
  all: vi.fn().mockReturnValue([]),
  prepare: vi.fn(),
  exec: vi.fn(),
  close: vi.fn(),
  isOpen: vi.fn().mockReturnValue(true),
  transaction: vi.fn((fn: () => void) => fn()),
  serialize: vi.fn(),
} as unknown as DatabaseService;

describe('AIProviderManager isolated inference wiring', () => {
  let manager: AIProviderManager | undefined;

  afterEach(async () => {
    if (manager) await manager.cleanup();
    manager = undefined;
    vi.mocked(TransformersProvider).mockClear();
  });

  it('forwards isolatedInference into TransformersProvider', async () => {
    const isolated: IsolatedInferenceClient = {
      isAvailable: () => true,
      embed: vi.fn(),
      generate: vi.fn(),
      warmupText: vi.fn(),
    };
    manager = new AIProviderManager(mockDb, {
      preferredProvider: 'auto',
      modelsPath: '/models',
      isolatedInference: isolated,
    });

    await manager.initialize();

    expect(TransformersProvider).toHaveBeenCalledWith(mockDb, {
      modelsPath: '/models',
      isolatedInference: isolated,
    });
  });
});
