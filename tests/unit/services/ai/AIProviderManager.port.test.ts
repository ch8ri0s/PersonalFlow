// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.1 (AD-29): AIProviderManager is the single generation port.
 *
 * Drives the REAL manager + OllamaProvider against a stubbed global fetch
 * (installed after import). The bundled Transformers service is mocked so
 * embeddings are observable without loading models.
 *
 * - every generating method reaches Ollama with the pinned contract;
 * - the stored `ai.mode` is ignored for routing; `ai.model` is read per call;
 * - an absent Ollama never blocks initialize(), embeddings still work;
 * - unreachable → typed error (chat / port), [] (extraction), a review
 *   verdict with no generation and no embedding (dedup, Story 91.8),
 *   business_contact/0 (sender classification);
 * - dedup failing while ready → embedding cosine as `confidence` only,
 *   `isDuplicate: false`, `requiresReview: true` (Story 91.8).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';

const hoisted = vi.hoisted(() => ({
  generateEmbedding: vi.fn(),
  generateChat: vi.fn(),
}));

vi.mock('../../../../src/services/kg/TransformersService', () => ({
  TransformersService: class {
    initialize = vi.fn(async () => {});
    cleanup = vi.fn(async () => {});
    generateEmbedding = hoisted.generateEmbedding;
    generateChat = hoisted.generateChat;
  },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import { AIProviderManager } from '../../../../src/services/ai/AIProviderManager';
import { LLMProviderRegistry } from '../../../../src/services/ai/LLMProviderRegistry';
import { AIModeProviderUnavailableError } from '../../../../src/services/ai/types';
import {
  OLLAMA_BASE_URL,
  OLLAMA_DEFAULT_MODEL,
} from '../../../../src/services/ai/ollamaConfig';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import type { SettingsService } from '../../../../src/services/kg/SettingsService';
import {
  installOllamaFetchStub,
  type OllamaFetchStub,
} from '../../../helpers/ollamaFetchStub';

function settingsWith(values: Record<string, unknown>): SettingsService {
  return {
    getSetting: vi.fn(async (key: string) => ({
      success: true,
      data: values[key] ?? null,
    })),
  } as unknown as SettingsService;
}

describe('AIProviderManager as the generation port (AD-29)', () => {
  let stub: OllamaFetchStub;
  let manager: AIProviderManager;

  beforeEach(() => {
    hoisted.generateEmbedding.mockResolvedValue({
      success: true,
      data: { embedding: new Float32Array(384).fill(0.5) },
    });
    stub = installOllamaFetchStub({ kind: 'reply', content: 'hi' });
  });

  afterEach(async () => {
    await manager?.cleanup();
    stub.restore();
    vi.clearAllMocks();
  });

  async function makeManager(
    values: Record<string, unknown> = {}
  ): Promise<AIProviderManager> {
    manager = new AIProviderManager(
      {} as IDatabaseAccess,
      { preferredProvider: 'auto' },
      settingsWith(values)
    );
    await manager.initialize();
    manager.stopPeriodicRetry();
    return manager;
  }

  describe('fresh startup without Ollama', () => {
    it('initialize() resolves and embeddings still work', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeManager({ 'ai.mode': 'ollama' });

      expect(mgr.getActiveProvider()).toBe('transformers');
      await expect(mgr.generateEmbedding('hello')).resolves.toHaveLength(384);
      expect(hoisted.generateEmbedding).toHaveBeenCalledWith('hello');
      expect(await mgr.canChat()).toBe(false);
    });

    it('chat() and port calls throw the typed unavailable error — no fallback to the bundled model', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeManager();

      await expect(
        mgr.chat([{ role: 'user', content: 'hi' }])
      ).rejects.toBeInstanceOf(AIModeProviderUnavailableError);
      await expect(
        mgr.generateText({ task: 'query', prompt: 'x' })
      ).rejects.toMatchObject({ reason: 'ollama_unreachable' });
      expect(hoisted.generateChat).not.toHaveBeenCalled();
    });

    it('extraction returns [] and sender classification its fallback (never throw)', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeManager();

      await expect(
        mgr.extractEntities('Sarah Chen works at Stripe', ['Contact'])
      ).resolves.toEqual([]);
      await expect(
        mgr.classifySender({ email: 'news@example.com' })
      ).resolves.toEqual({ classification: 'business_contact', confidence: 0 });
    });

    it('dedup analysis is a review verdict: no generation, no embedding (Story 91.8)', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeManager();
      hoisted.generateEmbedding.mockClear();
      const before = stub.chatCalls().length;

      const result = await mgr.analyzeForDuplication('a', 'b');
      expect(result).toMatchObject({
        isDuplicate: false,
        confidence: 0,
        requiresReview: true,
      });
      expect(stub.chatCalls()).toHaveLength(before);
      expect(hoisted.generateEmbedding).not.toHaveBeenCalled();
    });
  });

  describe('local AI not ready (Story 91.7 gate)', () => {
    function statusReader(read: () => Promise<{ state: string }>) {
      return {
        getStatus: vi.fn(read),
        getCachedStatus: vi.fn(() => null),
        invalidate: vi.fn(),
        onChange: vi.fn(() => () => undefined),
        start: vi.fn(),
        stop: vi.fn(),
      };
    }

    async function makeGatedManager(
      read: () => Promise<{ state: string }>
    ): Promise<AIProviderManager> {
      manager = new AIProviderManager(
        {} as IDatabaseAccess,
        { preferredProvider: 'auto' },
        settingsWith({}),
        statusReader(read) as never
      );
      await manager.initialize();
      manager.stopPeriodicRetry();
      return manager;
    }

    it.each([
      ['not_running', async () => ({ state: 'not_running' })],
      ['model_missing', async () => ({ state: 'model_missing' })],
      [
        'a status read that throws',
        async (): Promise<{ state: string }> => {
          throw new Error('status read failed');
        },
      ],
    ])(
      '%s: extraction → [] and sender → business_contact/0 without calling the port or warning',
      async (_label, read) => {
        const { logger } = await import('../../../../src/utils/logger');
        const mgr = await makeGatedManager(read);
        vi.mocked(logger.warn).mockClear();
        vi.mocked(logger.info).mockClear();

        await expect(
          mgr.extractEntities('Sarah Chen works at Stripe', ['Contact'])
        ).resolves.toEqual([]);
        await expect(
          mgr.classifySender({ email: 'anna@example.com' })
        ).resolves.toEqual({
          classification: 'business_contact',
          confidence: 0,
        });

        expect(stub.chatCalls()).toHaveLength(0);
        expect(logger.warn).not.toHaveBeenCalled();
        expect(logger.info).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['not_running', async () => ({ state: 'not_running' })],
      ['model_missing', async () => ({ state: 'model_missing' })],
      [
        'a status read that throws',
        async (): Promise<{ state: string }> => {
          throw new Error('status read failed');
        },
      ],
    ])(
      '%s: dedup → review verdict without generating or embedding (Story 91.8)',
      async (_label, read) => {
        const { logger } = await import('../../../../src/utils/logger');
        const mgr = await makeGatedManager(read);
        hoisted.generateEmbedding.mockClear();
        vi.mocked(logger.warn).mockClear();

        const result = await mgr.analyzeForDuplication('a@x.com', 'a@x.com');

        expect(result).toMatchObject({
          isDuplicate: false,
          confidence: 0,
          requiresReview: true,
        });
        expect(stub.chatCalls()).toHaveLength(0);
        expect(hoisted.generateEmbedding).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
      }
    );

    it('ready but generation fails: cosine as confidence, never isDuplicate (Story 91.8)', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeGatedManager(async () => ({ state: 'ready' }));
      hoisted.generateEmbedding.mockClear();

      // Identical embeddings → cosine 1.0, still not a merge verdict.
      const result = await mgr.analyzeForDuplication('a@x.com', 'a@x.com');

      expect(result).toMatchObject({
        isDuplicate: false,
        requiresReview: true,
        method: 'transformers-embeddings',
      });
      expect(result.confidence).toBeCloseTo(1, 5);
      expect(hoisted.generateEmbedding).toHaveBeenCalledTimes(2);
    });

    it('ready, generation and embedding both fail: error verdict for review (Story 91.8)', async () => {
      stub.setMode({ kind: 'down' });
      const mgr = await makeGatedManager(async () => ({ state: 'ready' }));
      hoisted.generateEmbedding.mockRejectedValue(new Error('embed down'));

      const result = await mgr.analyzeForDuplication('a', 'b');

      expect(result).toMatchObject({
        isDuplicate: false,
        confidence: 0,
        method: 'error',
        requiresReview: true,
      });
    });

    it('ready: extraction and sender classification reach the port', async () => {
      stub.setMode({ kind: 'reply', content: JSON.stringify([]) });
      const mgr = await makeGatedManager(async () => ({ state: 'ready' }));
      await mgr.extractEntities('Sarah Chen works at Stripe', ['Contact']);
      await mgr.classifySender({ email: 'anna@example.com' });
      expect(stub.chatCalls()).toHaveLength(2);
    });
  });

  describe('routing with Ollama up', () => {
    it('chat goes to Ollama whatever the stored ai.mode, with ai.model', async () => {
      const mgr = await makeManager({
        'ai.mode': 'local',
        'ai.model': 'qwen3.5:9b-q4_K_M',
      });

      await expect(
        mgr.chat([{ role: 'user', content: 'hi' }], { max_new_tokens: 512 })
      ).resolves.toBe('hi');
      const body = stub.chatCalls()[0].body!;
      expect(body.model).toBe('qwen3.5:9b-q4_K_M');
      expect(body.think).toBe(false);
      expect(body.options).toMatchObject({ num_ctx: 8192, num_predict: 512 });
      expect(hoisted.generateChat).not.toHaveBeenCalled();
    });

    it('a legacy ai.model value resolves to the default tag', async () => {
      const mgr = await makeManager({ 'ai.model': 'embedded' });
      await mgr.generateText({ task: 'chat', prompt: 'x' });
      expect(stub.chatCalls()[0].body!.model).toBe(OLLAMA_DEFAULT_MODEL);
    });

    it('extraction runs the extraction prompt on Ollama with think:false', async () => {
      stub.setMode({
        kind: 'reply',
        content: JSON.stringify([
          {
            type: 'Contact',
            name: 'Sarah Chen',
            properties: { first_name: 'Sarah', last_name: 'Chen' },
          },
        ]),
      });
      const mgr = await makeManager();

      const entities = await mgr.extractEntities('Sarah Chen of Stripe', [
        'Contact',
      ]);
      expect(entities).toHaveLength(1);
      expect(entities[0]).toMatchObject({
        type: 'Contact',
        name: 'Sarah Chen',
      });
      const body = stub.chatCalls()[0].body!;
      expect(body.think).toBe(false);
      expect(body.options).toMatchObject({ num_ctx: 8192, num_predict: 768 });
      expect(body.messages.at(-1).content).toContain('<user_content>');
    });

    it('dedup analysis runs on Ollama (greedy) and maps the JSON contract', async () => {
      stub.setMode({
        kind: 'reply',
        content: JSON.stringify({
          matched_fields: ['email'],
          conflicting_fields: [],
          reasoning: 'Same email.',
          is_duplicate: true,
          confidence: 0.9,
        }),
      });
      const mgr = await makeManager();

      const result = await mgr.analyzeForDuplication('a@x.com', 'a@x.com');
      expect(result).toMatchObject({
        isDuplicate: true,
        confidence: 0.9,
        method: 'ollama-llm',
        matchedFields: ['email'],
      });
      const body = stub.chatCalls()[0].body!;
      expect(body.think).toBe(false);
      expect(body.options.temperature).toBe(0);
    });

    it('dedup analysis extracts JSON from a fenced, chatty reply and sends the JSON hint', async () => {
      const verdict = JSON.stringify({
        matched_fields: ['email'],
        conflicting_fields: [],
        reasoning: 'Same email.',
        is_duplicate: true,
        confidence: 0.9,
      });
      stub.setMode({
        kind: 'reply',
        content: 'Sure:\n```json\n' + verdict + '\n```',
      });
      const mgr = await makeManager();

      const result = await mgr.analyzeForDuplication('a@x.com', 'a@x.com');
      expect(result).toMatchObject({
        isDuplicate: true,
        confidence: 0.9,
        method: 'ollama-llm',
      });
      const body = stub.chatCalls()[0].body!;
      const lastTurn = body.messages[body.messages.length - 1].content;
      expect(lastTurn).toMatch(
        /Please provide your response in valid JSON format\.$/
      );
      expect(body.options.temperature).toBe(0);
    });

    it('sender classification runs on Ollama (task classification)', async () => {
      stub.setMode({
        kind: 'reply',
        content: '{"classification":"mailing_list","confidence":0.92}',
      });
      const mgr = await makeManager();

      await expect(
        mgr.classifySender({ email: 'news@stripe.com' })
      ).resolves.toEqual({ classification: 'mailing_list', confidence: 0.92 });
      expect(stub.chatCalls()[0].body!.think).toBe(false);
    });

    it('generateObject sends the schema as format', async () => {
      stub.setMode({ kind: 'reply', content: '{"n":1}' });
      const mgr = await makeManager();
      const result = await mgr.generateObject({
        task: 'query',
        schema: z.object({ n: z.number() }),
        prompt: 'q',
      });
      expect(result.output).toEqual({ n: 1 });
      expect(stub.chatCalls()[0].body!.format).toMatchObject({
        type: 'object',
      });
    });

    it('every request targets the pinned base URL', async () => {
      const mgr = await makeManager();
      await mgr.generateText({ task: 'chat', prompt: 'x' });
      for (const call of stub.calls) {
        expect(call.url.startsWith(OLLAMA_BASE_URL)).toBe(true);
      }
    });
  });

  describe('LLMProviderRegistry is a stateless delegate', () => {
    it('forwards to the port and holds no client, cache, model or setting', async () => {
      const port = {
        generateText: vi.fn().mockResolvedValue('t'),
        generateObject: vi.fn().mockResolvedValue({ output: { a: 1 } }),
        classifySender: vi.fn().mockResolvedValue({
          classification: 'personal_contact',
          confidence: 1,
        }),
      };
      const registry = new LLMProviderRegistry(port);

      expect(await registry.generateText({ task: 'chat', prompt: 'p' })).toBe(
        't'
      );
      const schema = z.object({ a: z.number() });
      expect(
        await registry.generateObject({ task: 'query', schema, prompt: 'p' })
      ).toEqual({ output: { a: 1 } });
      expect(await registry.classifySender({ email: 'e@x.com' })).toEqual({
        classification: 'personal_contact',
        confidence: 1,
      });
      expect(port.generateText).toHaveBeenCalledWith({
        task: 'chat',
        prompt: 'p',
      });
      expect(Object.keys(registry)).toEqual(['port']);
    });

    it('over the real manager, reaches Ollama through the manager', async () => {
      const mgr = await makeManager();
      const registry = new LLMProviderRegistry(mgr);
      await registry.generateText({ task: 'extraction', prompt: 'x' });
      expect(stub.chatCalls()).toHaveLength(1);
    });
  });
});
