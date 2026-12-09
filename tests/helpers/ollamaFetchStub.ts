// SPDX-License-Identifier: EUPL-1.2
/**
 * Test helper (Story 91.1): stub `globalThis.fetch` with an in-memory Ollama.
 *
 * The stub is installed AFTER the module under test is imported, which is the
 * point: `OllamaProvider` must resolve `globalThis.fetch` at call time (so the
 * network guard installed on the global sees every request). Each recorded
 * call keeps the URL and the parsed JSON body actually sent.
 */
import { vi } from 'vitest';
import { OLLAMA_DEFAULT_MODEL } from '../../src/services/ai/ollamaConfig';

export interface RecordedOllamaCall {
  url: string;
  method: string;
  body: Record<string, any> | null;
}

export type OllamaStubMode =
  | { kind: 'reply'; content: string }
  | { kind: 'replies'; contents: string[] }
  | { kind: 'down' }
  | { kind: 'status'; status: number; error: string };

export interface OllamaFetchStub {
  calls: RecordedOllamaCall[];
  chatCalls(): RecordedOllamaCall[];
  setMode(mode: OllamaStubMode): void;
  restore(): void;
}

function connectionRefused(): TypeError {
  const error = new TypeError('fetch failed');
  (error as { cause?: unknown }).cause = Object.assign(
    new Error('connect ECONNREFUSED 127.0.0.1:11434'),
    { code: 'ECONNREFUSED' }
  );
  return error;
}

function chatResponse(content: string): Response {
  return new Response(
    JSON.stringify({
      model: 'stub',
      created_at: new Date().toISOString(),
      message: { role: 'assistant', content },
      done: true,
      done_reason: 'stop',
      prompt_eval_count: 1,
      eval_count: 1,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
}

export function installOllamaFetchStub(
  initial: OllamaStubMode = { kind: 'reply', content: 'ok' }
): OllamaFetchStub {
  const original = globalThis.fetch;
  let mode = initial;
  let replyIndex = 0;
  const calls: RecordedOllamaCall[] = [];

  const stub = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : String((input as { url?: string }).url ?? input);
    const rawBody = typeof init?.body === 'string' ? init.body : null;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: rawBody ? JSON.parse(rawBody) : null,
    });
    if (mode.kind === 'down') throw connectionRefused();
    if (mode.kind === 'status') {
      return new Response(JSON.stringify({ error: mode.error }), {
        status: mode.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    // Status probes (Story 91.2): a current Ollama with the default tag.
    if (url.endsWith('/api/version')) {
      return new Response(JSON.stringify({ version: '9.9.9' }), {
        status: 200,
      });
    }
    if (url.endsWith('/api/tags')) {
      return new Response(
        JSON.stringify({
          models: [{ name: OLLAMA_DEFAULT_MODEL, size: 3_400_000_000 }],
        }),
        { status: 200 }
      );
    }
    if (mode.kind === 'replies') {
      const content =
        mode.contents[Math.min(replyIndex, mode.contents.length - 1)];
      replyIndex++;
      return chatResponse(content);
    }
    return chatResponse(mode.content);
  });

  globalThis.fetch = stub as unknown as typeof fetch;

  return {
    calls,
    chatCalls: () => calls.filter((c) => c.url.endsWith('/api/chat')),
    setMode(next) {
      mode = next;
      replyIndex = 0;
    },
    restore() {
      globalThis.fetch = original;
    },
  };
}
