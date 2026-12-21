// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.1 (AD-29): the generation client's REAL request body.
 *
 * `globalThis.fetch` is stubbed AFTER the provider module is imported, so the
 * assertions also prove the client resolves fetch at call time (the network
 * guard wraps the global). Bodies are the JSON actually sent to Ollama.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';
import { OllamaProvider } from '../../../../src/services/ai/OllamaProvider';
import {
  OLLAMA_BASE_URL,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_NUM_CTX,
  resolveOllamaModel,
} from '../../../../src/services/ai/ollamaConfig';
import { AIModeProviderUnavailableError } from '../../../../src/services/ai/types';
import type { LLMTask } from '../../../../src/services/ai/llm-types';
import { verifyRequest } from '../../../../src/services/kg/privacy/NetworkAllowlistService';
import {
  installOllamaFetchStub,
  type OllamaFetchStub,
} from '../../../helpers/ollamaFetchStub';

describe('OllamaProvider request contract (AD-29)', () => {
  let stub: OllamaFetchStub;

  beforeEach(() => {
    stub = installOllamaFetchStub({ kind: 'reply', content: 'hello' });
  });

  afterEach(() => {
    stub.restore();
  });

  it('posts to the pinned loopback URL with model, num_ctx and think:false', async () => {
    const provider = new OllamaProvider();
    const text = await provider.generateText({ task: 'query', prompt: 'hi' });

    expect(text).toBe('hello');
    const [call] = stub.chatCalls();
    expect(call.url).toBe(`${OLLAMA_BASE_URL}/api/chat`);
    expect(call.body).toMatchObject({
      model: OLLAMA_DEFAULT_MODEL,
      options: { num_ctx: OLLAMA_NUM_CTX },
      think: false,
      stream: false,
    });
    expect(OLLAMA_NUM_CTX).toBe(8192);
  });

  it.each<LLMTask>(['query', 'extraction', 'dedup', 'classification', 'chat'])(
    'task %s sends an explicit think:false and num_ctx',
    async (task) => {
      const provider = new OllamaProvider();
      await provider.generateText({ task, prompt: 'x' });
      const body = stub.chatCalls()[0].body!;
      expect(body.think).toBe(false);
      expect(body.options.num_ctx).toBe(8192);
    }
  );

  it('uses the model from the resolver on every call', async () => {
    let stored: unknown = 'qwen3.5:9b-q4_K_M';
    const provider = new OllamaProvider(undefined, {
      resolveModel: async () => resolveOllamaModel(stored),
    });
    await provider.generateText({ task: 'chat', prompt: 'a' });
    stored = 'embedded';
    await provider.generateText({ task: 'chat', prompt: 'b' });

    const models = stub.chatCalls().map((c) => c.body!.model);
    expect(models).toEqual(['qwen3.5:9b-q4_K_M', 'qwen3.5:4b-q4_K_M']);
  });

  it('structured output carries the JSON schema as format and returns the parsed object', async () => {
    stub.setMode({ kind: 'reply', content: '{"answer":42}' });
    const provider = new OllamaProvider();
    const result = await provider.generateObject({
      task: 'query',
      schema: z.object({ answer: z.number() }),
      system: 'sys',
      prompt: 'q',
    });

    expect(result).toEqual({ output: { answer: 42 } });
    const body = stub.chatCalls()[0].body!;
    expect(body.format).toMatchObject({
      type: 'object',
      properties: { answer: { type: 'number' } },
    });
    expect(body.think).toBe(false);
    expect(body.messages[0]).toMatchObject({ role: 'system', content: 'sys' });
  });

  it('an answer that does not validate resolves to output:null (one request, no throw)', async () => {
    stub.setMode({ kind: 'reply', content: 'not json' });
    const provider = new OllamaProvider();
    const result = await provider.generateObject({
      task: 'query',
      schema: z.object({ answer: z.number() }),
      prompt: 'q',
    });

    expect(result.output).toBeNull();
    expect(result.error).toBeTruthy();
    expect(stub.chatCalls()).toHaveLength(1);
  });

  it('chat maps max_new_tokens to num_predict', async () => {
    const provider = new OllamaProvider();
    await provider.chat([{ role: 'user', content: 'hi' }], {
      max_new_tokens: 1024,
    });
    const body = stub.chatCalls()[0].body!;
    expect(body.options).toMatchObject({ num_ctx: 8192, num_predict: 1024 });
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('chat keeps system turns in order (role separation)', async () => {
    const provider = new OllamaProvider();
    await provider.chat([
      { role: 'system', content: 'be terse' },
      { role: 'user', content: 'hi' },
    ]);
    expect(stub.chatCalls()[0].body!.messages).toEqual([
      { role: 'system', content: 'be terse' },
      { role: 'user', content: 'hi' },
    ]);
  });

  it('an unreachable Ollama becomes the typed unavailable error', async () => {
    stub.setMode({ kind: 'down' });
    const provider = new OllamaProvider();

    const error = await provider
      .generateText({ task: 'query', prompt: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AIModeProviderUnavailableError);
    expect(error).toMatchObject({
      mode: 'ollama',
      reason: 'ollama_unreachable',
    });
    expect(stub.chatCalls()).toHaveLength(1);
  });

  it('structured output with Ollama down is one request and the typed error', async () => {
    stub.setMode({ kind: 'down' });
    const provider = new OllamaProvider();
    await expect(
      provider.generateObject({
        task: 'extraction',
        schema: z.object({ a: z.number() }),
        prompt: 'x',
      })
    ).rejects.toBeInstanceOf(AIModeProviderUnavailableError);
    expect(stub.chatCalls()).toHaveLength(1);
  });

  it('a missing model is the typed model_missing error, not unreachable', async () => {
    stub.setMode({ kind: 'status', status: 404, error: "model 'x' not found" });
    const provider = new OllamaProvider();
    const error = await provider
      .generateText({ task: 'chat', prompt: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AIModeProviderUnavailableError);
    expect(error).toMatchObject({ mode: 'ollama', reason: 'model_missing' });
  });

  it('maxOutputTokens 0 is sent as num_predict 0 (not dropped)', async () => {
    const provider = new OllamaProvider();
    await provider.generateText({
      task: 'query',
      prompt: 'x',
      maxOutputTokens: 0,
    });
    expect(stub.chatCalls()[0].body!.options.num_predict).toBe(0);
  });

  /** A stalled daemon: never answers, only settles when the request aborts. */
  function installStalledFetch(): (AbortSignal | undefined)[] {
    const signals: (AbortSignal | undefined)[] = [];
    // (afterEach's stub.restore() puts the original fetch back.)
    globalThis.fetch = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal ?? undefined;
          signals.push(signal);
          // Like real fetch: an already-aborted signal rejects at once.
          if (signal?.aborted) reject(signal.reason);
          signal?.addEventListener('abort', () => reject(signal.reason));
        })
    ) as unknown as typeof fetch;
    return signals;
  }

  it('bounds every request with a timeout: its own timeout is the typed ollama_timeout (Story 91.2)', async () => {
    const signals = installStalledFetch();
    const onUnavailable = vi.fn();
    const provider = new OllamaProvider(undefined, {
      requestTimeoutMs: 20,
      onUnavailable,
    });
    const error = await provider
      .generateText({ task: 'query', prompt: 'x' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AIModeProviderUnavailableError);
    expect(error).toMatchObject({ mode: 'ollama', reason: 'ollama_timeout' });
    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]!.aborted).toBe(true);
    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(onUnavailable.mock.calls[0][0]).toBe(error);
  });

  it("a caller's own abort is never mapped to ollama_timeout and never invalidates", async () => {
    installStalledFetch();
    const onUnavailable = vi.fn();
    const provider = new OllamaProvider(undefined, {
      requestTimeoutMs: 60_000,
      onUnavailable,
    });
    const controller = new AbortController();
    const pending = provider
      .generateText({
        task: 'query',
        prompt: 'x',
        abortSignal: controller.signal,
      })
      .catch((e: unknown) => e);
    controller.abort();
    const error = await pending;

    expect(error).not.toBeInstanceOf(AIModeProviderUnavailableError);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it('connection and model-missing failures call onUnavailable (status invalidation)', async () => {
    const onUnavailable = vi.fn();
    const provider = new OllamaProvider(undefined, { onUnavailable });

    stub.setMode({ kind: 'down' });
    await provider.generateText({ task: 'query', prompt: 'x' }).catch(() => {});
    stub.setMode({ kind: 'status', status: 404, error: "model 'x' not found" });
    await provider.generateText({ task: 'query', prompt: 'x' }).catch(() => {});

    expect(onUnavailable.mock.calls.map((c) => c[0].reason)).toEqual([
      'ollama_unreachable',
      'model_missing',
    ]);
  });

  it('initialize() and isAvailable() make no request: availability is the status read', async () => {
    let ready = true;
    const provider = new OllamaProvider(undefined, {
      isReady: async () => ready,
    });
    await provider.initialize();
    expect(await provider.isAvailable()).toBe(true);
    expect((await provider.getModelInfo()).available).toBe(true);
    ready = false;
    expect(await provider.isAvailable()).toBe(false);
    expect(stub.calls).toHaveLength(0);

    // Without a status getter it reports unavailable and never throws.
    expect(await new OllamaProvider().isAvailable()).toBe(false);
    const throwing = new OllamaProvider(undefined, {
      isReady: async () => {
        throw new Error('boom');
      },
    });
    expect(await throwing.isAvailable()).toBe(false);
  });

  it('the Ollama base URL passes the network allowlist', () => {
    expect(verifyRequest(OLLAMA_BASE_URL)).toBe(true);
    expect(verifyRequest(`${OLLAMA_BASE_URL}/api/chat`)).toBe(true);
  });
});

describe('resolveOllamaModel', () => {
  it.each([
    [undefined, 'qwen3.5:4b-q4_K_M'],
    [null, 'qwen3.5:4b-q4_K_M'],
    ['', 'qwen3.5:4b-q4_K_M'],
    ['   ', 'qwen3.5:4b-q4_K_M'],
    ['embedded', 'qwen3.5:4b-q4_K_M'],
    ['openai', 'qwen3.5:4b-q4_K_M'],
    [42, 'qwen3.5:4b-q4_K_M'],
    ['qwen3.5:9b-q4_K_M', 'qwen3.5:9b-q4_K_M'],
    ['llama3.2:3b', 'llama3.2:3b'],
  ])('%j → %s', (value, expected) => {
    expect(resolveOllamaModel(value)).toBe(expected);
  });

  it('no stray fetch mock leaks into the module under test', () => {
    expect(vi.isMockFunction(globalThis.fetch)).toBe(false);
  });
});
