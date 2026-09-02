// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it, vi } from 'vitest';
import { handleAIProcessRequest } from '../handleAIProcessRequest';
import type { InferencePipelines } from '../handleAIProcessRequest';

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

  it('serializes overlapping embed calls', async () => {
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

    const first = handleAIProcessRequest(
      {
        id: 'a',
        type: 'embed',
        payload: { input: 'a', pooling: 'mean', normalize: true },
      },
      impl
    );
    const second = handleAIProcessRequest(
      {
        id: 'b',
        type: 'embed',
        payload: { input: 'b', pooling: 'mean', normalize: true },
      },
      impl
    );

    await vi.waitFor(() => {
      expect(order).toEqual(['start:a']);
    });
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['start:a', 'end:a', 'start:b', 'end:b']);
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
});
