// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 — the ledger-wide agent call queue: per-session FIFO lanes, one
 * event-loop turn between two calls, the 32-call bound and the disconnect
 * drop. Structural only: deferreds and a yield spy, no wall clock.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const yields = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../../../../src/utils/yieldToEventLoop', async (importActual) => {
  const actual =
    await importActual<
      typeof import('../../../../../src/utils/yieldToEventLoop')
    >();
  return {
    yieldToEventLoop: () => {
      yields.count += 1;
      return actual.yieldToEventLoop();
    },
  };
});

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  AgentCallQueue,
  MAX_PENDING_AGENT_CALLS,
} from '../../../../../src/electron/main/agentLedger/agentCallQueue';

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: Error) => void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets every pending microtask and immediate run. */
async function settle(turns = 10): Promise<void> {
  for (let i = 0; i < turns; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe('AgentCallQueue', () => {
  beforeEach(() => {
    yields.count = 0;
  });

  it('bounds pending calls at 32', () => {
    expect(MAX_PENDING_AGENT_CALLS).toBe(32);
  });

  it('runs one session’s calls one at a time, in order, with a yield between each', async () => {
    const queue = new AgentCallQueue();
    const events: string[] = [];
    const gates = [deferred(), deferred(), deferred()];
    gates.forEach((gate, index) => {
      const n = index + 1;
      expect(
        queue.tryEnqueue('s1', async () => {
          events.push(`start ${n} (yields ${yields.count})`);
          await gate.promise;
          events.push(`end ${n}`);
        })
      ).toBe(true);
    });
    await settle();
    expect(events).toEqual(['start 1 (yields 0)']);
    gates[0].resolve();
    await settle();
    gates[1].resolve();
    await settle();
    gates[2].resolve();
    await settle();
    expect(events).toEqual([
      'start 1 (yields 0)',
      'end 1',
      'start 2 (yields 1)',
      'end 2',
      'start 3 (yields 2)',
      'end 3',
    ]);
    expect(queue.pending).toBe(0);
  });

  it('keeps each session FIFO and interleaves lanes at yields', async () => {
    const queue = new AgentCallQueue();
    const events: string[] = [];
    const call = (label: string) => async () => {
      events.push(label);
      await Promise.resolve();
    };
    queue.tryEnqueue('A', call('A1'));
    queue.tryEnqueue('A', call('A2'));
    queue.tryEnqueue('B', call('B1'));
    queue.tryEnqueue('B', call('B2'));
    await settle();
    expect(events.filter((e) => e.startsWith('A'))).toEqual(['A1', 'A2']);
    expect(events.filter((e) => e.startsWith('B'))).toEqual(['B1', 'B2']);
    // B1 does not wait for A2: lanes interleave.
    expect(events.indexOf('B1')).toBeLessThan(events.indexOf('A2'));
  });

  it('refuses the 33rd pending call, from any session, without queueing it', async () => {
    const queue = new AgentCallQueue();
    const gate = deferred();
    let ran = 0;
    for (let i = 0; i < MAX_PENDING_AGENT_CALLS; i++) {
      expect(
        queue.tryEnqueue(`s${i % 3}`, async () => {
          ran += 1;
          await gate.promise;
        })
      ).toBe(true);
    }
    expect(queue.pending).toBe(32);
    const refused = vi.fn(async () => undefined);
    expect(queue.tryEnqueue('other', refused)).toBe(false);
    expect(queue.pending).toBe(32);
    gate.resolve();
    await settle(60);
    expect(refused).not.toHaveBeenCalled();
    expect(ran).toBe(32);
    expect(queue.pending).toBe(0);
    // A slot freed is a slot available again.
    expect(queue.tryEnqueue('other', refused)).toBe(true);
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('drops a closed session’s queued calls; the executing one completes and slots are released', async () => {
    const queue = new AgentCallQueue();
    const gate = deferred();
    const ran: number[] = [];
    queue.tryEnqueue('s1', async () => {
      ran.push(1);
      await gate.promise;
      ran.push(-1);
    });
    for (let n = 2; n <= 5; n++) {
      queue.tryEnqueue('s1', async () => {
        ran.push(n);
      });
    }
    await settle();
    expect(queue.pending).toBe(5);
    expect(queue.dropSession('s1')).toBe(4);
    expect(queue.pending).toBe(1);
    gate.resolve();
    await settle();
    expect(ran).toEqual([1, -1]);
    expect(queue.pending).toBe(0);
    expect(queue.dropSession('s1')).toBe(0);
  });

  it('returns to zero after any mix of success, throw, refusal and drop', async () => {
    const queue = new AgentCallQueue({ maxPending: 4 });
    const gate = deferred();
    queue.tryEnqueue('a', async () => undefined);
    queue.tryEnqueue('a', () => Promise.reject(new Error('boom')));
    queue.tryEnqueue('b', async () => {
      await gate.promise;
    });
    queue.tryEnqueue('b', async () => undefined);
    expect(queue.tryEnqueue('c', async () => undefined)).toBe(false);
    await settle();
    queue.dropSession('b');
    gate.resolve();
    await settle();
    expect(queue.pending).toBe(0);
  });

  it('drops nothing for an unknown session', () => {
    expect(new AgentCallQueue().dropSession('nope')).toBe(0);
  });

  describe('Story 70.6: answer-then-drop and the drain', () => {
    it('answers each dropped call through its refusal callback, in order; the executing one is not refused', async () => {
      const queue = new AgentCallQueue();
      const gate = deferred();
      const refused: number[] = [];
      queue.tryEnqueue(
        's1',
        () => gate.promise,
        () => refused.push(1)
      );
      for (let n = 2; n <= 4; n++) {
        queue.tryEnqueue(
          's1',
          async () => undefined,
          () => refused.push(n)
        );
      }
      await settle();
      expect(queue.isExecuting('s1')).toBe(true);
      expect(queue.dropSession('s1')).toBe(3);
      expect(refused).toEqual([2, 3, 4]);
      expect(queue.pending).toBe(1);
      gate.resolve();
      await settle();
      expect(queue.pending).toBe(0);
      expect(queue.isExecuting('s1')).toBe(false);
    });

    it('a throwing refusal is logged; the other refusals still run and every slot is released', async () => {
      const { logger } = await import('../../../../../src/utils/logger');
      const queue = new AgentCallQueue();
      const gate = deferred();
      const refused = vi.fn();
      queue.tryEnqueue('s1', () => gate.promise);
      queue.tryEnqueue(
        's1',
        async () => undefined,
        () => {
          throw new Error('socket gone');
        }
      );
      queue.tryEnqueue('s1', async () => undefined, refused);
      await settle();
      expect(queue.dropSession('s1')).toBe(2);
      expect(refused).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        'Agent ledger: queued call refusal threw',
        { error: 'Error' }
      );
      gate.resolve();
      await settle();
      expect(queue.pending).toBe(0);
    });

    it('whenIdle resolves at once without a lane, and after the executing call otherwise', async () => {
      const queue = new AgentCallQueue();
      let idle = false;
      await queue.whenIdle('none');

      const gate = deferred();
      queue.tryEnqueue('s1', () => gate.promise);
      await settle();
      void queue.whenIdle('s1').then(() => {
        idle = true;
      });
      queue.dropSession('s1');
      await settle();
      expect(idle).toBe(false);
      gate.resolve();
      await settle();
      expect(idle).toBe(true);
      expect(queue.isExecuting('none')).toBe(false);
    });
  });
});
