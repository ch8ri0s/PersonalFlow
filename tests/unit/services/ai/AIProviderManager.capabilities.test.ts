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
import { LocalAIStatusService } from '../../../../src/services/ai/LocalAIStatusService';
import { createFakeLocalAIStatus } from '../../../helpers/fakeLocalAIStatus';
import { installOllamaFetchStub } from '../../../helpers/ollamaFetchStub';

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
    const manager = new AIProviderManager(
      mockDb,
      { mode: 'ollama' },
      undefined,
      createFakeLocalAIStatus(options.ollamaReachable ? 'ready' : 'not_running')
    );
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

  it('DW-395: Ollama running without ai.model pulled → chat and generate false', async () => {
    // A real status read against a fake Ollama: it answers, but the
    // configured tag is not in /api/tags.
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/version')) {
        return new Response(JSON.stringify({ version: '9.9.9' }));
      }
      if (url.endsWith('/api/tags')) {
        return new Response(JSON.stringify({ models: [] }));
      }
      return new Response('{}', { status: 404 });
    });
    const status = new LocalAIStatusService({
      fetch: fetch as unknown as typeof globalThis.fetch,
      exists: () => true,
      os: {
        platform: () => 'darwin',
        release: () => '24.0.0',
        arch: () => 'arm64',
        totalmem: () => 16 * 1024 ** 3,
        cpus: () => [{ model: 'Apple M2' }],
        homedir: () => '/Users/test',
      },
      env: {},
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    const manager = new AIProviderManager(
      mockDb,
      { mode: 'ollama' },
      undefined,
      status
    );
    (manager as any).providers.set(
      'transformers',
      createMockProvider('transformers', true)
    );

    const capabilities = await manager.getCapabilities();
    expect(capabilities).toEqual({ chat: false, generate: false, embed: true });
    expect(await manager.canChat()).toBe(false);
    expect((await manager.getLocalAIStatus()).state).toBe('model_missing');
  });

  it('canChat and getCapabilityStatus mirror the status read', async () => {
    const up = makeManager({ ollamaReachable: true });
    expect(await up.canChat()).toBe(true);
    expect(await up.getCapabilityStatus('generate')).toBe(true);
    const down = makeManager({ ollamaReachable: false });
    expect(await down.canChat()).toBe(false);
    expect(await down.getCapabilityStatus('embed')).toBe(true);
  });

  it('a failed generation call invalidates the cached status and refreshes it', async () => {
    const status = createFakeLocalAIStatus('ready');
    const manager = new AIProviderManager(mockDb, {}, undefined, status);
    const stub = installOllamaFetchStub({ kind: 'down' });
    try {
      await expect(
        manager.generateText({ task: 'query', prompt: 'x' })
      ).rejects.toMatchObject({ reason: 'ollama_unreachable' });
    } finally {
      stub.restore();
    }
    expect(status.invalidate).toHaveBeenCalledTimes(1);
    // A background (non-forced) read follows the invalidation.
    expect(status.getStatus).toHaveBeenCalledWith();
  });

  it('getLocalAIStatus forwards recheck and change listeners to the status read', async () => {
    const status = createFakeLocalAIStatus('not_running');
    const manager = new AIProviderManager(mockDb, {}, undefined, status);
    const seen: string[] = [];
    manager.onLocalAIStatusChange((s) => seen.push(s.state));

    await manager.getLocalAIStatus({ recheck: true });
    expect(status.getStatus).toHaveBeenCalledWith({ recheck: true });
    status.setState('ready');
    expect(seen).toEqual(['ready']);
  });
});
