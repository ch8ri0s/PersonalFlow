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
import type { LocalAIStatusReader } from '../../../../src/services/ai/AIProviderManager';
import type {
  LocalAIStatus,
  LocalAIStatusListener,
} from '../../../../src/services/ai/LocalAIStatusService';
import {
  createFakeLocalAIStatus,
  makeLocalAIStatus,
  type FakeLocalAIStatus,
} from '../../../helpers/fakeLocalAIStatus';

// initialize() builds a TransformersProvider: keep it inert here.
vi.mock('../../../../src/services/ai/TransformersProvider', () => ({
  TransformersProvider: class {
    name = 'transformers';
    isAvailable = vi.fn().mockResolvedValue(true);
    initialize = vi.fn().mockResolvedValue(undefined);
    generateEmbedding = vi.fn();
    extractEntities = vi.fn();
    analyzeForDuplication = vi.fn();
    getModelInfo = vi.fn().mockResolvedValue({ name: 'transformers' });
    cleanup = vi.fn().mockResolvedValue(undefined);
  },
}));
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
  // Ollama availability comes from the status read (Story 91.2).
  let localAIStatus: FakeLocalAIStatus = createFakeLocalAIStatus('ready');

  beforeEach(() => {
    localAIStatus = createFakeLocalAIStatus('ready');
  });

  afterEach(async () => {
    if (manager) {
      await manager.cleanup();
    }
    vi.clearAllMocks();
  });

  describe('Provider Selection', () => {
    it('should use Ollama when available in auto mode', async () => {
      // Create a fresh manager for this test
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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
      localAIStatus.setState('not_running');
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

      // Ollama unavailable, Transformers available
      const ollamaProvider = createMockProvider('ollama', false);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).isInitialized = true;

      await (manager as any).selectActiveProvider();

      expect(manager.getActiveProvider()).toBe('transformers');
    });

    it('Ollama availability is the status read, never a provider probe (Story 91.2)', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

      const ollamaProvider = createMockProvider('ollama', true);
      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).isInitialized = true;

      expect(await manager.isProviderAvailable('ollama')).toBe(true);
      localAIStatus.setState('model_missing');
      expect(await manager.isProviderAvailable('ollama')).toBe(false);
      expect(ollamaProvider.isAvailable).not.toHaveBeenCalled();
      // Reads go through the status cache: never a forced recheck.
      for (const call of localAIStatus.getStatus.mock.calls) {
        expect(call[0]?.recheck).not.toBe(true);
      }
    });

    it('caches transformers availability and re-checks after invalidation', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

      const transformersProvider = createMockProvider('transformers', true);
      (manager as any).providers.set('transformers', transformersProvider);
      (manager as any).isInitialized = true;

      await manager.isProviderAvailable('transformers');
      await manager.isProviderAvailable('transformers');
      expect(transformersProvider.isAvailable).toHaveBeenCalledTimes(1);

      manager.invalidateCache('transformers');
      await manager.isProviderAvailable('transformers');
      expect(transformersProvider.isAvailable).toHaveBeenCalledTimes(2);
    });
  });

  describe('getAIStatus', () => {
    it('should return available status when provider is working', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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
      manager = new AIProviderManager(
        mockDb,
        {
          preferredProvider: 'auto',
          enableFallback: true,
        },
        undefined,
        localAIStatus
      );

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
  });

  describe('Periodic Retry', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should start periodic retry on initialization', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);

      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);

      manager.startPeriodicRetry();

      expect((manager as any).retryIntervalId).not.toBeNull();

      // Clean up
      manager.stopPeriodicRetry();
    });

    it('the periodic retry never touches Ollama; cleanup stops the status refresh', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const ollamaProvider = createMockProvider('ollama', true);
      const transformersProvider = createMockProvider('transformers', true);
      (manager as any).providers.set('ollama', ollamaProvider);
      (manager as any).providers.set('transformers', transformersProvider);
      // Ollama active (the normal auto case with a ready Ollama).
      (manager as any).activeProviderName = 'ollama';

      manager.startPeriodicRetry();
      await vi.advanceTimersByTimeAsync((manager as any).RETRY_INTERVAL + 1);

      expect(transformersProvider.isAvailable).toHaveBeenCalled();
      expect(ollamaProvider.isAvailable).not.toHaveBeenCalled();
      expect(localAIStatus.getStatus).not.toHaveBeenCalled();
      expect(manager.getActiveProvider()).toBe('ollama');

      // Ollama no longer ready in the cache → auto re-selects, still no read.
      localAIStatus.setState('not_running');
      await vi.advanceTimersByTimeAsync((manager as any).RETRY_INTERVAL + 1);
      expect(manager.getActiveProvider()).toBe('transformers');
      expect(localAIStatus.getStatus).not.toHaveBeenCalled();

      await manager.cleanup();
      expect(localAIStatus.stop).toHaveBeenCalled();
    });

    it('should stop periodic retry on cleanup', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );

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

  describe('initialize() and the status read (Story 91.2)', () => {
    /** Cached status is null until the first getStatus() resolves `ready`. */
    function firstReadReader(): LocalAIStatusReader & {
      getStatus: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      resolveFirstRead: () => void;
    } {
      let cached: LocalAIStatus | null = null;
      const listeners = new Set<LocalAIStatusListener>();
      let resolveFirstRead!: () => void;
      const firstRead = new Promise<void>((r) => (resolveFirstRead = r));
      return {
        getStatus: vi.fn(async () => {
          await firstRead;
          if (!cached) {
            cached = makeLocalAIStatus('ready');
            for (const listener of listeners) listener(cached);
          }
          return cached;
        }),
        getCachedStatus: () => cached,
        invalidate: vi.fn(),
        onChange: (listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        start: vi.fn(),
        stop: vi.fn(),
        resolveFirstRead,
      };
    }

    it('starts the status refresh and one non-forced background read, without waiting on it', async () => {
      const reader = firstReadReader();
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        reader
      );

      // Resolves although the first status read is still pending.
      await manager.initialize();
      manager.stopPeriodicRetry();

      expect(reader.start).toHaveBeenCalledTimes(1);
      expect(reader.getStatus).toHaveBeenCalledTimes(1);
      expect(reader.getStatus).toHaveBeenCalledWith();
      reader.resolveFirstRead();
    });

    it('the active provider becomes ollama when the first read reports ready (no status at selection time)', async () => {
      const reader = firstReadReader();
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        reader
      );
      await manager.initialize();
      manager.stopPeriodicRetry();
      expect(manager.getActiveProvider()).toBe('transformers');

      reader.resolveFirstRead();
      await vi.waitFor(() =>
        expect(manager.getActiveProvider()).toBe('ollama')
      );
    });
  });
});
