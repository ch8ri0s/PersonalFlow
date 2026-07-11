// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.2 (AC4/AC5/AC6): per-capability availability in getAIStatus().
 *
 * The pre-fix bug (UU-1): status said available=true while chat() threw.
 * Capabilities must reflect ACTUAL serveability — generate/embed follow the
 * transformers health (they always run locally, mode-independent); chat
 * follows the ACTIVE provider and is false when the provider has no chat.
 * All existing AIStatus fields stay untouched (additive contract).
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

describe('AIProviderManager.getAIStatus capabilities (Story 51.2)', () => {
  let mockDb: IDatabaseAccess;

  beforeEach(() => {
    mockDb = {} as IDatabaseAccess;
  });

  function makeManager(options: {
    mode: 'local' | 'ollama';
    transformersAvailable?: boolean;
    activeChatless?: boolean;
  }): AIProviderManager {
    const transformers = createMockProvider(
      'transformers',
      options.transformersAvailable ?? true
    );
    const ollama = createMockProvider('ollama', true);
    if (options.activeChatless) {
      delete (ollama as { chat?: unknown }).chat;
    }
    const manager = new AIProviderManager(mockDb, { mode: options.mode });
    (manager as any).providers.set('transformers', transformers);
    (manager as any).providers.set('ollama', ollama);
    (manager as any).activeProviderName =
      options.mode === 'ollama' ? 'ollama' : 'transformers';
    (manager as any).isInitialized = true;
    return manager;
  }

  it('transformers active + healthy → all three capabilities true', async () => {
    const mgr = makeManager({ mode: 'local' });
    const status = await mgr.getAIStatus();

    expect(status.capabilities).toEqual({
      chat: true,
      generate: true,
      embed: true,
    });
  });

  it('existing AIStatus fields are unchanged (additive contract, AC5)', async () => {
    const mgr = makeManager({ mode: 'local' });
    const status = await mgr.getAIStatus();

    expect(status.available).toBe(true);
    expect(status.provider).toBe('transformers');
    expect(status.degradedFeatures).toEqual([]);
    expect(status.providerDetails).toBeDefined();
    expect(status.lastCheckedAt !== undefined).toBe(true);
  });

  it('active provider without chat() → chat false, generate/embed follow transformers', async () => {
    const mgr = makeManager({ mode: 'ollama', activeChatless: true });
    const status = await mgr.getAIStatus();

    expect(status.capabilities.chat).toBe(false);
    expect(status.capabilities.generate).toBe(true);
    expect(status.capabilities.embed).toBe(true);
  });

  it('unhealthy transformers → generate/embed false; chat false in local mode', async () => {
    const mgr = makeManager({ mode: 'local', transformersAvailable: false });
    const status = await mgr.getAIStatus();

    expect(status.capabilities).toEqual({
      chat: false,
      generate: false,
      embed: false,
    });
  });

  it('getCapabilityStatus accessor mirrors getAIStatus capabilities', async () => {
    const mgr = makeManager({ mode: 'local' });
    expect(await mgr.getCapabilityStatus('chat')).toBe(true);
    expect(await mgr.getCapabilityStatus('generate')).toBe(true);
    expect(await mgr.getCapabilityStatus('embed')).toBe(true);
  });
});
