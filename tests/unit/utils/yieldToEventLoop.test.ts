// SPDX-License-Identifier: EUPL-1.2
/** Story 70.4 — the shared event-loop yield. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { yieldToEventLoop } from '../../../src/utils/yieldToEventLoop';

describe('yieldToEventLoop', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets work queued before it run first (one event-loop turn)', async () => {
    const order: string[] = [];
    setImmediate(() => order.push('queued work'));
    await yieldToEventLoop();
    order.push('after yield');
    expect(order).toEqual(['queued work', 'after yield']);
  });

  it('does not resolve synchronously or within the microtask queue', async () => {
    let resolved = false;
    const pending = yieldToEventLoop().then(() => {
      resolved = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(resolved).toBe(false);
    await pending;
    expect(resolved).toBe(true);
  });

  it('still resolves while a test has fake timers installed', async () => {
    vi.useFakeTimers();
    await expect(yieldToEventLoop()).resolves.toBeUndefined();
  });
});
