// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-capability availability in getAIStatus() (Story 51.2, re-based on
 * AD-29 by Story 91.1).
 *
 * Capabilities reflect ACTUAL serveability: `chat` and `generate` follow
 * Ollama (the only generation backend); `embed` follows the local
 * Transformers.js provider, which never depends on Ollama. `available` /
 * `degradedFeatures` track the embeddings provider, so an absent Ollama never
 * marks semantic search or embeddings degraded.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { AIProvider } from '../../../../src/services/ai/types';

function createMockProvider(name: string, available: boolean): AIProvider {
  return {
    name,
    isAvailable: vi.fn().mockResolvedValue(available),
    initialize: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi.fn().mockResolvedValue([0.1]),
    extractEntities: vi.fn().mockResolvedValue([]),
    analyzeForDuplication: vi
      .fn()
      .mockResolvedValue({ isDuplicate: false, confidence: 0 }),
    getModelInfo: vi.fn().mockResolvedValue({ name, available }),
    chat: vi.fn().mockResolvedValue('reply from ' + name),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AIProviderManager.getAIStatus capabilities (AD-29)', () => {
  let mockDb: IDatabaseAccess;

  beforeEach(() => {
    mockDb = {} as IDatabaseAccess;
  });

  function makeManager(options: {
    ollamaReachable: boolean;
    transformersAvailable?: boolean;
  }): AIProviderManager {
    const manager = new AIProviderManager(mockDb, { mode: 'ollama' });
    (manager as any).providers.set(
      'transformers',
      createMockProvider('transformers', options.transformersAvailable ?? true)
    );
    (manager as any).providers.set(
      'ollama',
      createMockProvider('ollama', options.ollamaReachable)
    );
    (manager as any).activeProviderName = options.ollamaReachable
      ? 'ollama'
      : 'transformers';
    (manager as any).isInitialized = true;
    return manager;
  }

  it('Ollama reachable + transformers healthy → all three capabilities true', async () => {
    const status = await makeManager({ ollamaReachable: true }).getAIStatus();
    expect(status.capabilities).toEqual({
      chat: true,
      generate: true,
      embed: true,
    });
    expect(status.available).toBe(true);
    expect(status.degradedFeatures).toEqual([]);
  });

  it('Ollama unreachable → chat/generate false, embeddings unaffected and nothing degraded', async () => {
    const status = await makeManager({ ollamaReachable: false }).getAIStatus();
    expect(status.capabilities).toEqual({
      chat: false,
      generate: false,
      embed: true,
    });
    expect(status.available).toBe(true);
    expect(status.provider).toBe('transformers');
    expect(status.degradedFeatures).toEqual([]);
  });

  it('existing AIStatus fields are present (additive contract)', async () => {
    const status = await makeManager({ ollamaReachable: true }).getAIStatus();
    expect(status.providerDetails).toBeDefined();
    expect(status.lastCheckedAt !== undefined).toBe(true);
  });

  it('unhealthy transformers → embed false and embedding features degraded', async () => {
    const status = await makeManager({
      ollamaReachable: true,
      transformersAvailable: false,
    }).getAIStatus();
    expect(status.capabilities.embed).toBe(false);
    expect(status.capabilities.chat).toBe(true);
    expect(status.available).toBe(false);
    expect(status.degradedFeatures).toContain('semantic-search');
  });

  it('canChat and getCapabilityStatus mirror the Ollama probe', async () => {
    const up = makeManager({ ollamaReachable: true });
    expect(await up.canChat()).toBe(true);
    expect(await up.getCapabilityStatus('generate')).toBe(true);
    const down = makeManager({ ollamaReachable: false });
    expect(await down.canChat()).toBe(false);
    expect(await down.getCapabilityStatus('embed')).toBe(true);
  });
});
