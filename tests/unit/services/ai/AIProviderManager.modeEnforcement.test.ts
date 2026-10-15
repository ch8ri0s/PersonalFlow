// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProviderManager — Layer 2 mode enforcement tests.
 *
 * Covers the hard invariant that:
 * - embeddings, entity extraction, and duplicate detection ALWAYS run on
 *   the Transformers.js provider regardless of active mode;
 * - `chat` strictly honors the active provider when `mode` is set
 *   (no silent cross-mode fallback);
 * - `mode='ollama'` with Ollama unavailable throws and does NOT silently
 *   fall back to Transformers.js for chat;
 * - `mode='cloud'` chat routes through the LLMProviderRegistry-selected
 *   provider (#593) and fails fast (typed) when it cannot serve;
 * - the chat availability signal is honest: no configuration reports
 *   canChat()=true and then fails chat() with a not-implemented error (#593).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Mock } from 'vitest';

// chatViaRegistry lazily imports `generateText` from 'ai' — mock it so
// cloud-mode routing can be asserted without real SDK calls.
const generateTextMock = vi.hoisted(() => vi.fn());
vi.mock('ai', () => ({ generateText: generateTextMock }));

import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { TransformersProvider } from '../../../../src/services/ai/TransformersProvider';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { AIProvider } from '../../../../src/services/ai/types';
import type { LLMRegistryChatPort } from '../../../../src/services/ai/helpers/AIProviderHelpers';
import { AIModeProviderUnavailableError } from '../../../../src/services/ai/types';

function createMockProvider(name: string, available: boolean): AIProvider {
  return {
    name,
    isAvailable: vi.fn().mockResolvedValue(available),
    initialize: vi.fn().mockResolvedValue(undefined),
    generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    extractEntities: vi.fn().mockResolvedValue([]),
    analyzeForDuplication: vi
      .fn()
      .mockResolvedValue({ isDuplicate: false, confidence: 0 }),
    getModelInfo: vi.fn().mockResolvedValue({
      name,
      embeddingModel: 'mock-embedding',
      available,
    }),
    chat: vi.fn().mockResolvedValue('chat response from ' + name),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AIProviderManager mode enforcement (Layer 2)', () => {
  let mockDb: IDatabaseAccess;
  let transformers: AIProvider;
  let ollama: AIProvider;

  beforeEach(() => {
    mockDb = {} as IDatabaseAccess;
    transformers = createMockProvider('transformers', true);
    ollama = createMockProvider('ollama', true);
  });

  function makeManager(
    mode: 'local' | 'cloud' | 'ollama',
    ollamaAvailable = true
  ): AIProviderManager {
    ollama = createMockProvider('ollama', ollamaAvailable);
    const manager = new AIProviderManager(mockDb, { mode });
    (manager as any).providers.set('transformers', transformers);
    (manager as any).providers.set('ollama', ollama);
    (manager as any).activeProviderName =
      mode === 'ollama' && ollamaAvailable ? 'ollama' : 'transformers';
    (manager as any).isInitialized = true;
    return manager;
  }

  describe('embedding invariant', () => {
    it('mode=local routes embeddings to transformers', async () => {
      const mgr = makeManager('local');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });

    it('mode=cloud still routes embeddings to transformers (privacy invariant)', async () => {
      const mgr = makeManager('cloud');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });

    it('mode=ollama still routes embeddings to transformers (privacy invariant)', async () => {
      const mgr = makeManager('ollama');
      await mgr.generateEmbedding('hello');
      expect(transformers.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(ollama.generateEmbedding).not.toHaveBeenCalled();
    });
  });

  describe('entity extraction invariant', () => {
    it('mode=cloud still routes extractEntities to transformers', async () => {
      const mgr = makeManager('cloud');
      await mgr.extractEntities('text', ['Contact']);
      expect(transformers.extractEntities).toHaveBeenCalled();
      expect(ollama.extractEntities).not.toHaveBeenCalled();
    });

    it('mode=ollama still routes extractEntities to transformers', async () => {
      const mgr = makeManager('ollama');
      await mgr.extractEntities('text', ['Contact']);
      expect(transformers.extractEntities).toHaveBeenCalled();
      expect(ollama.extractEntities).not.toHaveBeenCalled();
    });
  });

  describe('duplicate detection invariant', () => {
    it('mode=cloud still routes analyzeForDuplication to transformers', async () => {
      const mgr = makeManager('cloud');
      await mgr.analyzeForDuplication('a', 'b');
      expect(transformers.analyzeForDuplication).toHaveBeenCalled();
      expect(ollama.analyzeForDuplication).not.toHaveBeenCalled();
    });
  });

  describe('chat routing', () => {
    it('mode=ollama routes chat to ollama when active', async () => {
      const mgr = makeManager('ollama');
      const result = await mgr.chat([{ role: 'user', content: 'hi' }]);
      expect(ollama.chat).toHaveBeenCalled();
      expect(result).toContain('ollama');
    });

    it('mode=ollama chat does NOT silently fall back when ollama throws', async () => {
      const mgr = makeManager('ollama');
      (ollama.chat as Mock).mockRejectedValueOnce(new Error('ollama down'));
      await expect(mgr.chat([{ role: 'user', content: 'hi' }])).rejects.toThrow(
        'ollama down'
      );
      expect(transformers.chat).not.toHaveBeenCalled();
    });

    it('mode=local forwards chat options to the active provider (DW-10)', async () => {
      const mgr = makeManager('local');
      const messages = [{ role: 'user' as const, content: 'hi' }];

      await mgr.chat(messages, { max_new_tokens: 1024 });

      expect(transformers.chat).toHaveBeenCalledWith(messages, {
        max_new_tokens: 1024,
      });
    });

    it('mode=local passes no options when the caller gives none', async () => {
      const mgr = makeManager('local');

      await mgr.chat([{ role: 'user', content: 'hi' }]);

      expect((transformers.chat as Mock).mock.calls[0][1]).toBeUndefined();
    });

    it('mode=ollama forwards options to the active provider, which ignores them', async () => {
      const mgr = makeManager('ollama');
      const messages = [{ role: 'user' as const, content: 'hi' }];

      await mgr.chat(messages, { max_new_tokens: 1024 });

      expect(ollama.chat).toHaveBeenCalledWith(messages, {
        max_new_tokens: 1024,
      });
      expect(transformers.chat).not.toHaveBeenCalled();
    });
  });

  describe('cloud-mode chat routing (#593)', () => {
    beforeEach(() => {
      generateTextMock.mockReset();
    });

    function makeRegistry(
      overrides?: Partial<LLMRegistryChatPort>
    ): LLMRegistryChatPort & { selectModel: Mock; getModel: Mock } {
      return {
        selectModel: vi
          .fn()
          .mockResolvedValue('anthropic:claude-sonnet-4-20250514'),
        getModel: vi.fn().mockReturnValue({ modelId: 'anthropic-model' }),
        ...overrides,
      } as LLMRegistryChatPort & { selectModel: Mock; getModel: Mock };
    }

    it('mode=cloud routes chat through the registry-selected provider, not transformers/ollama', async () => {
      const mgr = makeManager('cloud');
      const registry = makeRegistry();
      mgr.setLLMRegistry(registry);
      generateTextMock.mockResolvedValue({ text: 'cloud says hi' });

      const result = await mgr.chat([{ role: 'user', content: 'hi' }]);

      expect(result).toBe('cloud says hi');
      expect(registry.selectModel).toHaveBeenCalledWith('chat');
      expect(registry.getModel).toHaveBeenCalledWith(
        'anthropic:claude-sonnet-4-20250514'
      );
      expect(generateTextMock).toHaveBeenCalledWith(
        expect.objectContaining({
          model: { modelId: 'anthropic-model' },
          messages: [{ role: 'user', content: 'hi' }],
        })
      );
      expect(transformers.chat).not.toHaveBeenCalled();
      expect(ollama.chat).not.toHaveBeenCalled();
    });

    it('mode=cloud drops chat options — a local budget must never cap a cloud model (DW-10)', async () => {
      const mgr = makeManager('cloud');
      mgr.setLLMRegistry(makeRegistry());
      generateTextMock.mockResolvedValue({ text: 'cloud says hi' });

      await mgr.chat([{ role: 'user', content: 'hi' }], {
        max_new_tokens: 1024,
      });

      const request = generateTextMock.mock.calls[0][0];
      expect(request).not.toHaveProperty('maxOutputTokens');
      expect(request).not.toHaveProperty('max_new_tokens');
      expect(JSON.stringify(request)).not.toContain('1024');
    });

    it('mode=cloud chat fails fast with a typed error when no registry is wired', async () => {
      const mgr = makeManager('cloud');
      await expect(
        mgr.chat([{ role: 'user', content: 'hi' }])
      ).rejects.toThrowError(AIModeProviderUnavailableError);
      expect(transformers.chat).not.toHaveBeenCalled();
      expect(ollama.chat).not.toHaveBeenCalled();
      expect(generateTextMock).not.toHaveBeenCalled();
    });

    it('mode=cloud chat propagates the typed no_api_key error from the registry (no fallback)', async () => {
      const mgr = makeManager('cloud');
      const registry = makeRegistry({
        selectModel: vi
          .fn()
          .mockRejectedValue(
            new AIModeProviderUnavailableError(
              'cloud',
              'no_api_key',
              'Anthropic API key is not configured or consent not granted'
            )
          ) as unknown as LLMRegistryChatPort['selectModel'],
      });
      mgr.setLLMRegistry(registry);

      await expect(
        mgr.chat([{ role: 'user', content: 'hi' }])
      ).rejects.toMatchObject({
        name: 'AIModeProviderUnavailableError',
        reason: 'no_api_key',
      });
      expect(transformers.chat).not.toHaveBeenCalled();
      expect(ollama.chat).not.toHaveBeenCalled();
      expect(generateTextMock).not.toHaveBeenCalled();
    });

    it('mode=cloud chat fails honestly when the registry selects the in-app SLM (mode drift)', async () => {
      const mgr = makeManager('cloud');
      const registry = makeRegistry({
        selectModel: vi
          .fn()
          .mockResolvedValue(
            null
          ) as unknown as LLMRegistryChatPort['selectModel'],
      });
      mgr.setLLMRegistry(registry);

      await expect(
        mgr.chat([{ role: 'user', content: 'hi' }])
      ).rejects.toThrowError(AIModeProviderUnavailableError);
      expect(generateTextMock).not.toHaveBeenCalled();
    });
  });

  describe('honest chat availability (#593)', () => {
    function makeThrowingChatProvider(name: string): AIProvider {
      // Mirrors the real TransformersProvider contract until #565: chat()
      // exists but throws not-implemented, and canChat() reports false.
      const provider = createMockProvider(name, true);
      (provider.chat as Mock).mockRejectedValue(
        new Error(
          'Chat interface not supported by Transformers.js provider. Please use Ollama provider for chat features.'
        )
      );
      provider.canChat = vi.fn().mockResolvedValue(false);
      return provider;
    }

    it('mode=local reports canChat()=false when the local provider cannot serve chat', async () => {
      transformers = makeThrowingChatProvider('transformers');
      const mgr = makeManager('local');
      await expect(mgr.canChat()).resolves.toBe(false);
    });

    it('mode=cloud reports canChat()=false without a wired registry', async () => {
      const mgr = makeManager('cloud');
      await expect(mgr.canChat()).resolves.toBe(false);
    });

    it('mode=cloud reports canChat()=false when the registry cannot select a model (no API key)', async () => {
      const mgr = makeManager('cloud');
      mgr.setLLMRegistry({
        selectModel: vi
          .fn()
          .mockRejectedValue(
            new AIModeProviderUnavailableError('cloud', 'no_api_key')
          ),
        getModel: vi.fn(),
      });
      await expect(mgr.canChat()).resolves.toBe(false);
    });

    it('mode=cloud reports canChat()=true when the registry can select a cloud model', async () => {
      const mgr = makeManager('cloud');
      mgr.setLLMRegistry({
        selectModel: vi.fn().mockResolvedValue('anthropic:claude'),
        getModel: vi.fn().mockReturnValue({}),
      });
      await expect(mgr.canChat()).resolves.toBe(true);
    });

    it('mode=ollama reports canChat()=true when ollama is reachable and false when not', async () => {
      const up = makeManager('ollama', true);
      await expect(up.canChat()).resolves.toBe(true);

      const down = makeManager('ollama', false);
      // makeManager pins activeProviderName='transformers' when ollama is
      // down; the mock transformers here mirrors the real one (no chat serve).
      transformers = makeThrowingChatProvider('transformers');
      (down as any).providers.set('transformers', transformers);
      await expect(down.canChat()).resolves.toBe(false);
    });

    it('no configuration reports chat-available and then fails chat() with not-implemented', async () => {
      // Every configuration in which chat() would reject with a
      // not-implemented error MUST report canChat()=false beforehand, and
      // every configuration reporting true MUST serve chat().
      transformers = makeThrowingChatProvider('transformers');

      const scenarios: Array<{
        name: string;
        mgr: AIProviderManager;
        expectServable: boolean;
      }> = [];

      // mode=local — local SLM chat unimplemented until #565
      scenarios.push({
        name: 'mode=local',
        mgr: makeManager('local'),
        expectServable: false,
      });

      // mode=cloud without registry
      scenarios.push({
        name: 'mode=cloud unwired',
        mgr: makeManager('cloud'),
        expectServable: false,
      });

      // mode=cloud with servable registry
      const cloudMgr = makeManager('cloud');
      cloudMgr.setLLMRegistry({
        selectModel: vi.fn().mockResolvedValue('anthropic:claude'),
        getModel: vi.fn().mockReturnValue({ modelId: 'anthropic-model' }),
      });
      generateTextMock.mockResolvedValue({ text: 'served' });
      scenarios.push({
        name: 'mode=cloud wired',
        mgr: cloudMgr,
        expectServable: true,
      });

      // mode=ollama reachable
      scenarios.push({
        name: 'mode=ollama',
        mgr: makeManager('ollama', true),
        expectServable: true,
      });

      for (const scenario of scenarios) {
        const reported = await scenario.mgr.canChat();
        expect(reported, `${scenario.name}: canChat`).toBe(
          scenario.expectServable
        );
        const attempt = scenario.mgr.chat([{ role: 'user', content: 'hi' }]);
        if (reported) {
          await expect(attempt, `${scenario.name}: chat`).resolves.toBeTypeOf(
            'string'
          );
        } else {
          await expect(attempt, `${scenario.name}: chat`).rejects.toThrow();
        }
      }
    });
  });

  describe('TransformersProvider local chat (Story 51.2 / #565)', () => {
    it('serves chat via a real implementation and derives serveability from availability', () => {
      const provider = new TransformersProvider({} as IDatabaseAccess);
      // #565 landed local Gemma chat: chat() is now a real implementation
      // (behaviour covered by TransformersProvider.chat.test.ts), superseding
      // the interim "not supported" throw. The provider deliberately does NOT
      // override canChat(), so AIProviderManager derives chat serveability from
      // provider availability instead of a hard-coded false.
      expect(typeof provider.chat).toBe('function');
      expect(
        (provider as unknown as { canChat?: () => unknown }).canChat
      ).toBeUndefined();
    });
  });
});
