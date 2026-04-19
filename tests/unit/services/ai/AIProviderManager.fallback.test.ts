import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
  type Mock,
} from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import type { DatabaseService } from '../../../../src/types/services';
import type {
  AIProvider,
  ProviderModelInfo,
} from '../../../../src/services/ai/types';

// Mock database service
const mockDb: DatabaseService = {
  run: vi.fn().mockReturnValue({ changes: 0 }),
  get: vi.fn().mockReturnValue(undefined),
  all: vi.fn().mockReturnValue([]),
  prepare: vi.fn().mockReturnValue({
    run: vi.fn().mockReturnValue({ changes: 0 }),
    get: vi.fn().mockReturnValue(undefined),
    all: vi.fn().mockReturnValue([]),
  }),
  exec: vi.fn(),
  close: vi.fn(),
  isOpen: vi.fn().mockReturnValue(true),
  transaction: vi.fn((fn: () => void) => fn()),
  serialize: vi.fn(),
};

// Mock provider factory
function createMockProvider(name: string, available: boolean): AIProvider {
  const provider = {
    name,
    isAvailable: vi.fn().mockResolvedValue(available),
    initialize: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi
      .fn()
      .mockResolvedValue(new Float32Array(384).fill(0.5)),
    extractEntities: vi.fn().mockResolvedValue([]),
    analyzeForDuplication: vi.fn().mockResolvedValue({
      isDuplicate: false,
      confidence: 0,
    }),
    getModelInfo: vi.fn().mockResolvedValue({
      name,
      available,
      embeddingModel: 'test-model',
      embeddingDimensions: 384,
    } as ProviderModelInfo),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
  return provider;
}

describe('AIProviderManager Fallback Chain', () => {
  let manager: AIProviderManager;

  afterEach(async () => {
    if (manager) {
      await manager.cleanup();
    }
    vi.clearAllMocks();
  });

  describe('Provider Selection', () => {
    it('should use Ollama when available in auto mode', async () => {
      // Create a fresh manager for this test
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      // Mock providers - both available
      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      // Access private providers map
      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).isInitialized = true;

      // Select active provider
      await (manager as any).selectActiveProvider();

      expect(manager.getActiveProvider()).toBe('ollama');
    });

    it('should fall back to Transformers when Ollama is unavailable in auto mode', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      // Ollama unavailable, Transformers available
      const ollamaProvider = createMockProvider('ollama', false);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).isInitialized = true;

      await (manager as any).selectActiveProvider();

      expect(manager.getActiveProvider()).toBe('transformers');
    });

    it('should cache provider availability', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).isInitialized = true;

      // First check - should call provider
      await manager.isProviderAvailable('ollama');
      expect(ollamaProvider.isAvailable).toHaveBeenCalledTimes(1);

      // Second check within TTL - should use cache
      await manager.isProviderAvailable('ollama');
      expect(ollamaProvider.isAvailable).toHaveBeenCalledTimes(1);
    });

    it('should invalidate cache and re-check', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).isInitialized = true;

      // First check
      await manager.isProviderAvailable('ollama');
      expect(ollamaProvider.isAvailable).toHaveBeenCalledTimes(1);

      // Invalidate and re-check
      manager.invalidateCache('ollama');
      await manager.isProviderAvailable('ollama');
      expect(ollamaProvider.isAvailable).toHaveBeenCalledTimes(2);
    });
  });

  describe('getAIStatus', () => {
    it('should return available status when provider is working', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'ollama';
      (manager as any).isInitialized = true;

      const status = await manager.getAIStatus();

      expect(status.available).toBe(true);
      expect(status.provider).toBe('ollama');
      expect(status.degradedFeatures).toHaveLength(0);
    });

    it('should list degraded features when AI is unavailable', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', false);
      const transformersProvider = createMockProvider('transformers', false);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'transformers';
      (manager as any).isInitialized = true;

      const status = await manager.getAIStatus();

      expect(status.available).toBe(false);
      expect(status.provider).toBe(null);
      expect(status.degradedFeatures).toContain('semantic-search');
      expect(status.degradedFeatures).toContain('entity-extraction');
      expect(status.degradedFeatures).toContain('duplicate-detection');
      expect(status.degradedFeatures).toContain('embedding-generation');
    });

    it('should include provider details in status', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'ollama';
      (manager as any).isInitialized = true;

      const status = await manager.getAIStatus();

      expect(status.providerDetails).toBeDefined();
      expect(status.providerDetails.ollama).toBeDefined();
      expect(status.providerDetails.ollama.active).toBe(true);
      expect(status.providerDetails.transformers).toBeDefined();
      expect(status.providerDetails.transformers.active).toBe(false);
    });
  });

  describe('Embedding invariant (always local Transformers.js)', () => {
    // Layer 2: embeddings, entity extraction, and duplicate detection are
    // hard-pinned to the Transformers.js provider regardless of the active
    // provider name or mode. This is a privacy guarantee — vectors never
    // leave the device.

    it('generateEmbedding always uses transformers even when Ollama is active', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'ollama';
      (manager as any).isInitialized = true;

      await manager.generateEmbedding('test text');

      expect(transformersProvider.generateEmbedding).toHaveBeenCalledWith(
        'test text'
      );
      expect(ollamaProvider.generateEmbedding).not.toHaveBeenCalled();
    });

    it('generateEmbedding propagates transformers errors (no cross-provider fallback)', async () => {
      manager = new AIProviderManager(mockDb, {
        preferredProvider: 'auto',
        enableFallback: true,
      });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);
      (transformersProvider.generateEmbedding as Mock).mockRejectedValueOnce(
        new Error('Transformers failed')
      );

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'ollama';
      (manager as any).isInitialized = true;

      await expect(manager.generateEmbedding('test text')).rejects.toThrow(
        'Transformers failed'
      );
      expect(ollamaProvider.generateEmbedding).not.toHaveBeenCalled();
    });

    it('extractEntities always uses transformers regardless of active provider', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).activeProviderName = 'ollama';
      (manager as any).isInitialized = true;

      await manager.extractEntities('test text', ['Contact']);

      expect(transformersProvider.extractEntities).toHaveBeenCalled();
      expect(ollamaProvider.extractEntities).not.toHaveBeenCalled();
    });
  });

  describe('Periodic Retry', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should start periodic retry on initialization', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);

      manager.startPeriodicRetry();

      expect((manager as any).retryIntervalId).not.toBeNull();

      // Clean up
      manager.stopPeriodicRetry();
    });

    it('should stop periodic retry on cleanup', async () => {
      manager = new AIProviderManager(mockDb, { preferredProvider: 'auto' });

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);

      manager.startPeriodicRetry();
      expect((manager as any).retryIntervalId).not.toBeNull();

      await manager.cleanup();
      expect((manager as any).retryIntervalId).toBeNull();
    });
  });
});
