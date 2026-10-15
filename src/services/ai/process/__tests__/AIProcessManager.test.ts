// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProcessManager — spawn, RPC, crash restart. Production code talks to
 * Electron utilityProcess through an injected fork; this file never imports
 * electron.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIProcessManager } from '../AIProcessManager';
import type { AIProcessRequest, UtilityChild } from '../protocol';

vi.mock('../../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

class FakeChild implements UtilityChild {
  readonly posted: AIProcessRequest[] = [];
  killed = false;
  private readonly messageListeners: Array<(payload: unknown) => void> = [];
  private readonly exitListeners: Array<(code: number) => void> = [];

  postMessage(message: unknown): void {
    this.posted.push(message as AIProcessRequest);
  }

  on(event: 'message' | 'exit', listener: (...args: unknown[]) => void): void {
    if (event === 'message') {
      this.messageListeners.push(listener as (payload: unknown) => void);
    } else {
      this.exitListeners.push(listener as (code: number) => void);
    }
  }

  emitMessage(payload: unknown): void {
    for (const listener of this.messageListeners) listener(payload);
  }

  emitExit(code: number): void {
    for (const listener of this.exitListeners) listener(code);
  }

  kill(): void {
    this.killed = true;
    this.emitExit(0);
  }
}

function replyToPing(child: FakeChild): void {
  const ping = child.posted.find((m) => m.type === 'ping');
  if (!ping) throw new Error('expected ping');
  child.emitMessage({ id: ping.id, success: true, result: 'pong' });
}

async function waitForPing(child: FakeChild): Promise<void> {
  await vi.waitFor(() => {
    expect(child.posted.some((m) => m.type === 'ping')).toBe(true);
  });
}

async function spawnHealthy(
  manager: AIProcessManager,
  child: FakeChild
): Promise<void> {
  const spawned = manager.spawn();
  await waitForPing(child);
  replyToPing(child);
  await spawned;
}

async function spawnHealthyFromForks(
  manager: AIProcessManager,
  children: FakeChild[]
): Promise<void> {
  const spawned = manager.spawn();
  await vi.waitFor(() => {
    expect(children.length).toBeGreaterThan(0);
  });
  const child = children[children.length - 1]!;
  await waitForPing(child);
  replyToPing(child);
  await spawned;
}

describe('AIProcessManager', () => {
  it('becomes available after the child answers ping', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
    });

    await spawnHealthy(manager, child);

    expect(manager.isAvailable()).toBe(true);
  });

  it('returns a Float32Array from embed RPC even when the child sends number[]', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
    });
    await spawnHealthy(manager, child);

    const resultPromise = manager.embed({
      input: 'hello',
      pooling: 'mean',
      normalize: true,
    });
    await vi.waitFor(() => {
      expect(child.posted.some((m) => m.type === 'embed')).toBe(true);
    });
    const request = child.posted.find((m) => m.type === 'embed')!;
    child.emitMessage({
      id: request.id,
      success: true,
      result: { data: [0.1, 0.2] },
    });

    const result = await resultPromise;
    expect(result.data).toBeInstanceOf(Float32Array);
    expect(Array.from(result.data)).toEqual(
      Array.from(Float32Array.from([0.1, 0.2]))
    );
  });

  it('returns generate RPC results', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
    });
    await spawnHealthy(manager, child);

    const resultPromise = manager.generate({
      messages: [{ role: 'user', content: 'hi' }],
      options: { max_new_tokens: 8 },
    });
    await vi.waitFor(() => {
      expect(child.posted.some((m) => m.type === 'generate')).toBe(true);
    });
    const request = child.posted.find((m) => m.type === 'generate')!;
    const pipelineOutput = [
      { generated_text: [{ role: 'assistant', content: 'ok' }] },
    ];
    child.emitMessage({
      id: request.id,
      success: true,
      result: pipelineOutput,
    });

    await expect(resultPromise).resolves.toEqual(pipelineOutput);
  });

  it('respawns after an unexpected exit using injected backoff', async () => {
    const children: FakeChild[] = [];
    const sleep = vi.fn().mockResolvedValue(undefined);
    const manager = new AIProcessManager({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
      modulePath: '/virtual/aiProcess.js',
      sleep,
      backoffMs: () => 10,
    });

    await spawnHealthyFromForks(manager, children);
    children[0]!.emitExit(1);

    await vi.waitFor(() => {
      expect(children).toHaveLength(2);
    });
    expect(sleep).toHaveBeenCalledWith(10);
    replyToPing(children[1]!);

    await vi.waitFor(() => {
      expect(manager.isAvailable()).toBe(true);
    });
  });

  it('does not respawn after shutdown', async () => {
    const children: FakeChild[] = [];
    const manager = new AIProcessManager({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
      modulePath: '/virtual/aiProcess.js',
    });

    await spawnHealthyFromForks(manager, children);
    await manager.shutdown();

    expect(manager.isAvailable()).toBe(false);
    expect(children[0]!.killed).toBe(true);
    await Promise.resolve();
    expect(children).toHaveLength(1);
  });

  it('kills the child and stays unavailable when ping times out', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
      pingTimeoutMs: 20,
    });

    await expect(manager.spawn()).rejects.toThrow(/timeout/);
    expect(manager.isAvailable()).toBe(false);
    expect(child.killed).toBe(true);
  });

  it('rejects spawn after shutdown and coalesces in-flight spawn', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
    });
    await manager.shutdown();
    await expect(manager.spawn()).rejects.toThrow(/shut down/);

    const healthy = new FakeChild();
    const live = new AIProcessManager({
      fork: () => healthy,
      modulePath: '/virtual/aiProcess.js',
    });
    const first = live.spawn();
    const second = live.spawn();
    await waitForPing(healthy);
    replyToPing(healthy);
    await Promise.all([first, second]);
    expect(live.isAvailable()).toBe(true);
  });

  it('warmupText and failed embed RPC surface errors', async () => {
    const child = new FakeChild();
    const manager = new AIProcessManager({
      fork: () => child,
      modulePath: '/virtual/aiProcess.js',
    });
    await spawnHealthy(manager, child);

    const warm = manager.warmupText();
    await vi.waitFor(() => {
      expect(child.posted.some((m) => m.type === 'warmup-text')).toBe(true);
    });
    const warmReq = child.posted.find((m) => m.type === 'warmup-text')!;
    child.emitMessage({ id: warmReq.id, success: true });
    await warm;

    const embedMissing = manager.embed({
      input: 'x',
      pooling: 'mean',
      normalize: true,
    });
    await vi.waitFor(() => {
      expect(child.posted.filter((m) => m.type === 'embed')).toHaveLength(1);
    });
    const embedReq = child.posted.find((m) => m.type === 'embed')!;
    child.emitMessage({ id: embedReq.id, success: true, result: {} });
    await expect(embedMissing).rejects.toThrow(/no data/);

    const generateFail = manager.generate({
      messages: [],
      options: {},
    });
    await vi.waitFor(() => {
      expect(child.posted.some((m) => m.type === 'generate')).toBe(true);
    });
    const genReq = child.posted.find((m) => m.type === 'generate')!;
    child.emitMessage({
      id: genReq.id,
      success: false,
      error: 'generate failed',
    });
    await expect(generateFail).rejects.toThrow(/generate failed/);
  });

  it('rejects RPC when the process is not available', async () => {
    const manager = new AIProcessManager({
      fork: () => new FakeChild(),
      modulePath: '/virtual/aiProcess.js',
    });
    await expect(
      manager.embed({ input: 'x', pooling: 'mean', normalize: true })
    ).rejects.toThrow(/not available/);
  });

  it('stops restarting after maxRestarts', async () => {
    const children: FakeChild[] = [];
    const sleep = vi.fn().mockResolvedValue(undefined);
    const manager = new AIProcessManager({
      fork: () => {
        const child = new FakeChild();
        children.push(child);
        return child;
      },
      modulePath: '/virtual/aiProcess.js',
      sleep,
      backoffMs: () => 1,
      maxRestarts: 0,
    });

    await spawnHealthyFromForks(manager, children);
    children[0]!.emitExit(1);

    await vi.waitFor(() => {
      expect(manager.isAvailable()).toBe(false);
    });
    await Promise.resolve();
    expect(children).toHaveLength(1);
  });

  describe('generate timeout scales with the requested output budget (DW-10)', () => {
    const BASE_TIMEOUT_MS = 20;

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Drain every queued microtask (setImmediate stays real below). */
    const flushMicrotasks = (): Promise<void> =>
      new Promise((resolve) => {
        setImmediate(resolve);
      });

    it.each([
      ['no budget', {}, BASE_TIMEOUT_MS],
      [
        'max_new_tokens 120 (sender classification)',
        { max_new_tokens: 120 },
        BASE_TIMEOUT_MS,
      ],
      [
        'max_new_tokens 200 (generateText default)',
        { max_new_tokens: 200 },
        BASE_TIMEOUT_MS,
      ],
      ['max_new_tokens 512', { max_new_tokens: 512 }, BASE_TIMEOUT_MS],
      ['a non-number budget', { max_new_tokens: '1024' }, BASE_TIMEOUT_MS],
      [
        'a non-finite budget',
        { max_new_tokens: Number.POSITIVE_INFINITY },
        BASE_TIMEOUT_MS,
      ],
      ['max_new_tokens 768', { max_new_tokens: 768 }, 30],
      ['max_new_tokens 1000 (rounded up)', { max_new_tokens: 1000 }, 40],
      ['max_new_tokens 1024', { max_new_tokens: 1024 }, 2 * BASE_TIMEOUT_MS],
    ])(
      '%s (options %o) → rejects with the timeout error after %ims',
      async (_label, options, expectedTimeoutMs) => {
        const child = new FakeChild();
        const manager = new AIProcessManager({
          fork: () => child,
          modulePath: '/virtual/aiProcess.js',
          generateTimeoutMs: BASE_TIMEOUT_MS,
        });
        await spawnHealthy(manager, child);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        let settled = false;
        const outcome = manager
          .generate({ messages: [], options })
          .then(
            () => 'resolved',
            (error: Error) => error.message
          )
          .finally(() => {
            settled = true;
          });

        // Still pending 1ms before its deadline — for a raised budget that
        // is well past the base timeout.
        await vi.advanceTimersByTimeAsync(expectedTimeoutMs - 1);
        await flushMicrotasks();
        expect(settled).toBe(false);

        await vi.advanceTimersByTimeAsync(1);
        await flushMicrotasks();
        expect(settled).toBe(true);
        await expect(outcome).resolves.toBe('AI process timeout (generate)');
      }
    );
  });
});
