// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it, vi } from 'vitest';
import { handleAIProcessRequest } from '../handleAIProcessRequest';
import type { InferencePipelines } from '../handleAIProcessRequest';
import {
  AI_PROCESS_QUEUED_REQUEST_TYPES,
  type AIProcessRequest,
} from '../protocol';

/** Let every pending microtask and one macrotask turn run. */
const flushTurn = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

function pipelines(
  overrides: Partial<InferencePipelines> = {}
): InferencePipelines {
  return {
    embed: vi.fn().mockResolvedValue({ data: new Float32Array([1, 2]) }),
    generate: vi.fn().mockResolvedValue([{ generated_text: 'ok' }]),
    warmupText: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('handleAIProcessRequest', () => {
  it('answers ping with pong', async () => {
    const response = await handleAIProcessRequest(
      { id: '1', type: 'ping' },
      pipelines()
    );
    expect(response).toEqual({ id: '1', success: true, result: 'pong' });
  });

  it('routes embed to the injected pipeline', async () => {
    const impl = pipelines();
    const response = await handleAIProcessRequest(
      {
        id: '2',
        type: 'embed',
        payload: { input: 'hello', pooling: 'mean', normalize: true },
      },
      impl
    );
    expect(impl.embed).toHaveBeenCalledWith('hello', {
      pooling: 'mean',
      normalize: true,
    });
    expect(response.success).toBe(true);
    expect(response.id).toBe('2');
  });

  it('serializes overlapping embed calls and reports each start only when it is dequeued (DW-211)', async () => {
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const impl = pipelines({
      embed: vi.fn().mockImplementation(async (input: string) => {
        order.push(`start:${input}`);
        if (input === 'a') await firstGate;
        order.push(`end:${input}`);
        return { data: [0] };
      }),
    });
    const hooks = {
      onStart: (id: string): void => {
        order.push(`started:${id}`);
      },
    };

    const first = handleAIProcessRequest(
      {
        id: 'a',
        type: 'embed',
        payload: { input: 'a', pooling: 'mean', normalize: true },
      },
      impl,
      hooks
    );
    const second = handleAIProcessRequest(
      {
        id: 'b',
        type: 'embed',
        payload: { input: 'b', pooling: 'mean', normalize: true },
      },
      impl,
      hooks
    );

    try {
      await vi.waitFor(() => {
        expect(order).toEqual(['started:a', 'start:a']);
      });
      // `b` is still waiting behind `a`: it must not report started yet.
      await flushTurn();
      await flushTurn();
      expect(order).toEqual(['started:a', 'start:a']);
    } finally {
      // The inference queue is module-global: never leave it gated, or a
      // failure here would hang every later test in this file.
      releaseFirst();
    }
    await Promise.all([first, second]);
    expect(order).toEqual([
      'started:a',
      'start:a',
      'end:a',
      'started:b',
      'start:b',
      'end:b',
    ]);
  });

  it('calls onStart for every queued request type and never for ping (DW-211)', async () => {
    const onStart = vi.fn();
    const impl = pipelines();
    const queued: AIProcessRequest[] = [
      {
        id: 'e1',
        type: 'embed',
        payload: { input: 'x', pooling: 'mean', normalize: true },
      },
      { id: 'g1', type: 'generate', payload: { messages: [], options: {} } },
      { id: 'w1', type: 'warmup-text' },
    ];
    // Main arms the queue backstop exactly for these types; keep both sides
    // of the contract in lockstep.
    expect(queued.map((request) => request.type)).toEqual([
      ...AI_PROCESS_QUEUED_REQUEST_TYPES,
    ]);

    for (const request of queued) {
      const response = await handleAIProcessRequest(request, impl, {
        onStart,
      });
      expect(response).toMatchObject({ id: request.id, success: true });
    }
    await handleAIProcessRequest({ id: 'p1', type: 'ping' }, impl, {
      onStart,
    });

    expect(onStart.mock.calls).toEqual([['e1'], ['g1'], ['w1']]);
  });

  it('reports started before running work that then fails', async () => {
    const onStart = vi.fn();
    const impl = pipelines({
      generate: vi.fn().mockImplementation(async () => {
        expect(onStart).toHaveBeenCalledWith('gf');
        throw new Error('generation exploded');
      }),
    });

    const response = await handleAIProcessRequest(
      { id: 'gf', type: 'generate', payload: { messages: [], options: {} } },
      impl,
      { onStart }
    );

    expect(onStart).toHaveBeenCalledOnce();
    expect(response).toEqual({
      id: 'gf',
      success: false,
      error: 'generation exploded',
    });
  });

  it('returns a failed response for unknown types', async () => {
    const response = await handleAIProcessRequest(
      { id: 'x', type: 'nope' },
      pipelines()
    );
    expect(response.success).toBe(false);
    expect(response.id).toBe('x');
    expect(response.error).toMatch(/unknown/i);
  });

  it('rejects malformed requests without an id', async () => {
    const response = await handleAIProcessRequest(
      { type: 'ping' },
      pipelines()
    );
    expect(response).toEqual({
      id: '',
      success: false,
      error: 'Malformed AI process request',
    });
  });

  it('routes generate and warmup-text through the injected pipelines', async () => {
    const impl = pipelines();
    const messages = [{ role: 'user', content: 'hi' }];
    const options = { max_new_tokens: 4 };

    const generated = await handleAIProcessRequest(
      { id: 'g', type: 'generate', payload: { messages, options } },
      impl
    );
    const warmed = await handleAIProcessRequest(
      { id: 'w', type: 'warmup-text' },
      impl
    );

    expect(impl.generate).toHaveBeenCalledWith(messages, options);
    expect(impl.warmupText).toHaveBeenCalledOnce();
    expect(generated).toEqual({
      id: 'g',
      success: true,
      result: [{ generated_text: 'ok' }],
    });
    expect(warmed).toEqual({ id: 'w', success: true });
  });

  it('maps pipeline throws to a failed response', async () => {
    const impl = pipelines({
      embed: vi.fn().mockRejectedValue(new Error('onnx exploded')),
    });
    const response = await handleAIProcessRequest(
      {
        id: 'e',
        type: 'embed',
        payload: { input: 'x', pooling: 'mean', normalize: true },
      },
      impl
    );
    expect(response).toEqual({
      id: 'e',
      success: false,
      error: 'onnx exploded',
    });
  });
});
