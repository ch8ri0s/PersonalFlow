// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager — cache and error-handling branch coverage
 *
 * Supplements AIProviderManager.fallback.test.ts with paths not yet covered:
 *   - invalidateCache() with no argument clears all providers
 *   - isProviderAvailable() for an unknown provider name returns false
 *   - checkProviderHealth throws -> returns false (does not propagate)
 *   - getAIStatus sets lastCheckedAt after a successful check
 */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import {
  createFakeLocalAIStatus,
  type FakeLocalAIStatus,
} from '../../../helpers/fakeLocalAIStatus';
import type { DatabaseService } from '../../../../src/types/services';
import type {
  AIProvider,
  ProviderModelInfo,
} from '../../../../src/services/ai/types';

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
} as any;

function createMockProvider(name: string, available: boolean): AIProvider {
  return {
    name,
    isAvailable: vi.fn().mockResolvedValue(available),
    initialize: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi
      .fn()
      .mockResolvedValue(new Float32Array(384).fill(0.1)),
    extractEntities: vi.fn().mockResolvedValue([]),
    analyzeForDuplication: vi
      .fn()
      .mockResolvedValue({ isDuplicate: false, confidence: 0 }),
    getModelInfo: vi.fn().mockResolvedValue({
      name,
      available,
      embeddingModel: 'test-model',
      embeddingDimensions: 384,
    } as ProviderModelInfo),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AIProviderManager — cache and error branches', () => {
  let manager: AIProviderManager;
  // Ollama availability comes from the status read (Story 91.2).
  let localAIStatus: FakeLocalAIStatus = createFakeLocalAIStatus('ready');

  beforeEach(() => {
    localAIStatus = createFakeLocalAIStatus('ready');
  });

  afterEach(async () => {
    if (manager) await manager.cleanup();
    vi.clearAllMocks();
  });

  describe('isProviderAvailable', () => {
    it('returns false immediately for an unknown provider name', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const result = await manager.isProviderAvailable('unknown-provider');
      expect(result).toBe(false);
    });

    it('returns cached value without calling health check within TTL', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', true);
      (manager as any).providers.set('transformers', provider);

      // First call — hits the real health check
      await manager.isProviderAvailable('transformers');
      expect(provider.isAvailable).toHaveBeenCalledTimes(1);

      // Second call within TTL — must use the cached value
      await manager.isProviderAvailable('transformers');
      expect(provider.isAvailable).toHaveBeenCalledTimes(1);
    });

    it('re-checks after cache is invalidated (stale path)', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', true);
      (manager as any).providers.set('transformers', provider);

      await manager.isProviderAvailable('transformers');
      expect(provider.isAvailable).toHaveBeenCalledTimes(1);

      // Force stale by pushing checkedAt back beyond TTL
      const cachedEntry = (manager as any).providerCache.get('transformers');
      cachedEntry.checkedAt = Date.now() - (manager as any).CACHE_TTL - 1;

      await manager.isProviderAvailable('transformers');
      expect(provider.isAvailable).toHaveBeenCalledTimes(2);
    });
  });

  describe('checkProviderHealth', () => {
    it('returns false when provider.isAvailable() throws, without propagating', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', false);
      (provider.isAvailable as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Provider crashed')
      );
      (manager as any).providers.set('transformers', provider);

      // checkProviderHealth is private; exercise it through isProviderAvailable
      const result = await manager.isProviderAvailable('transformers');
      expect(result).toBe(false);
    });
  });

  describe('invalidateCache', () => {
    it('clears all cached entries when called with no argument', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const p1 = createMockProvider('ollama', true);
      const p2 = createMockProvider('transformers', true);
      (manager as any).providers.set('ollama', p1);
      (manager as any).providers.set('transformers', p2);

      // Populate the cache (Ollama is served by the status read, not here)
      await manager.isProviderAvailable('ollama');
      await manager.isProviderAvailable('transformers');
      expect((manager as any).providerCache.size).toBe(1);

      // Clear all
      manager.invalidateCache();
      expect((manager as any).providerCache.size).toBe(0);
    });

    it('clears only the named provider when a name is supplied', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const p1 = createMockProvider('ollama', true);
      const p2 = createMockProvider('transformers', true);
      (manager as any).providers.set('ollama', p1);
      (manager as any).providers.set('transformers', p2);

      await manager.isProviderAvailable('ollama');
      await manager.isProviderAvailable('transformers');

      manager.invalidateCache('ollama');

      // Only transformers should remain cached
      expect((manager as any).providerCache.has('ollama')).toBe(false);
      expect((manager as any).providerCache.has('transformers')).toBe(true);
    });
  });

  describe('getAIStatus', () => {
    it('returns empty degradedFeatures when provider is available', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', true);
      (manager as any).providers.set('transformers', provider);
      (manager as any).activeProviderName = 'transformers';

      const status = await manager.getAIStatus();
      expect(status.available).toBe(true);
      expect(status.degradedFeatures).toHaveLength(0);
      expect(status.provider).toBe('transformers');
    });

    it('lists all degraded features when active provider is unavailable', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', false);
      (manager as any).providers.set('transformers', provider);
      (manager as any).activeProviderName = 'transformers';

      const status = await manager.getAIStatus();
      expect(status.available).toBe(false);
      expect(status.provider).toBeNull();
      expect(status.degradedFeatures).toContain('semantic-search');
      expect(status.degradedFeatures).toContain('entity-extraction');
      expect(status.degradedFeatures).toContain('duplicate-detection');
      expect(status.degradedFeatures).toContain('embedding-generation');
    });

    it('populates lastCheckedAt after isProviderAvailable is called', async () => {
      manager = new AIProviderManager(
        mockDb,
        { preferredProvider: 'auto' },
        undefined,
        localAIStatus
      );
      const provider = createMockProvider('transformers', true);
      (manager as any).providers.set('transformers', provider);
      (manager as any).activeProviderName = 'transformers';

      // Initially null
      expect((manager as any).lastCheckedAt).toBeNull();

      const status = await manager.getAIStatus();
      // getAIStatus calls isProviderAvailable which sets lastCheckedAt
      expect(status.lastCheckedAt).not.toBeNull();
    });
  });
});
