// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProcessManager — spawn, RPC, crash restart. Production code talks to
 * Electron utilityProcess through an injected fork; this file never imports
 * electron.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AIProcessManager,
  type AIProcessManagerOptions,
} from '../AIProcessManager';
import {
  AI_PROCESS_QUEUE_TIMEOUT_MS,
  isAIProcessStartedNotice,
  type AIProcessRequest,
  type AIProcessRequestType,
  type UtilityChild,
} from '../protocol';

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

function postedOf(
  child: FakeChild,
  type: AIProcessRequestType
): AIProcessRequest {
  const request = child.posted.find((m) => m.type === type);
  if (!request) throw new Error(`expected a posted ${type} request`);
  return request;
}

/** Settlement probe: `result` is 'resolved' or the rejection message. */
function track(promise: Promise<unknown>): {
  settled: boolean;
  result: Promise<string>;
} {
  const tracked = {
    settled: false,
    result: promise.then(
      () => 'resolved',
      (error: Error) => error.message
    ),
  };
  void tracked.result.finally(() => {
    tracked.settled = true;
  });
  return tracked;
}

/** Drain every queued microtask (setImmediate stays real under the fakes). */
const flushMicrotasks = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flushMicrotasks();
}

const spyOnSetTimeout = () => vi.spyOn(globalThis, 'setTimeout');
type SetTimeoutSpy = ReturnType<typeof spyOnSetTimeout>;

/** Delays the manager scheduled, in order — asserted instead of wall-clock. */
const scheduledDelays = (spy: SetTimeoutSpy): unknown[] =>
  spy.mock.calls.map((call) => call[1]);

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
    const QUEUE_TIMEOUT_MS = 1_000;

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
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
      '%s (options %o) → rejects with the timeout error %ims after it starts',
      async (_label, options, expectedTimeoutMs) => {
        const child = new FakeChild();
        const manager = new AIProcessManager({
          fork: () => child,
          modulePath: '/virtual/aiProcess.js',
          generateTimeoutMs: BASE_TIMEOUT_MS,
          queueTimeoutMs: QUEUE_TIMEOUT_MS,
        });
        await spawnHealthy(manager, child);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const setTimeoutSpy = spyOnSetTimeout();

        const outcome = track(manager.generate({ messages: [], options }));
        const request = postedOf(child, 'generate');

        // Queued behind other work (DW-211): only the backstop is armed, so
        // waiting far past the execution timeout does not time it out.
        expect(scheduledDelays(setTimeoutSpy)).toEqual([QUEUE_TIMEOUT_MS]);
        await advance(expectedTimeoutMs * 5);
        expect(outcome.settled).toBe(false);

        // Dequeued: the (budget-scaled) execution timeout starts now.
        child.emitMessage({ id: request.id, started: true });
        expect(scheduledDelays(setTimeoutSpy)).toEqual([
          QUEUE_TIMEOUT_MS,
          expectedTimeoutMs,
        ]);
        expect(vi.getTimerCount()).toBe(1);

        // Still pending 1ms before its deadline — for a raised budget that
        // is well past the base timeout.
        await advance(expectedTimeoutMs - 1);
        expect(outcome.settled).toBe(false);

        await advance(1);
        expect(outcome.settled).toBe(true);
        await expect(outcome.result).resolves.toBe(
          'AI process timeout (generate)'
        );
      }
    );
  });

  describe('queue-aware RPC deadline: execution timeout starts on dequeue (DW-211)', () => {
    const EMBED_TIMEOUT_MS = 20;
    const QUEUE_TIMEOUT_MS = 1_000;

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    async function setup(
      overrides: Partial<AIProcessManagerOptions> = {}
    ): Promise<{
      child: FakeChild;
      manager: AIProcessManager;
      setTimeoutSpy: SetTimeoutSpy;
    }> {
      const child = new FakeChild();
      const manager = new AIProcessManager({
        fork: () => child,
        modulePath: '/virtual/aiProcess.js',
        embedTimeoutMs: EMBED_TIMEOUT_MS,
        queueTimeoutMs: QUEUE_TIMEOUT_MS,
        ...overrides,
      });
      await spawnHealthy(manager, child);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const setTimeoutSpy = spyOnSetTimeout();
      return { child, manager, setTimeoutSpy };
    }

    const embedPayload = {
      input: 'queued',
      pooling: 'mean',
      normalize: true,
    } as const;

    it('defaults the queue backstop to AI_PROCESS_QUEUE_TIMEOUT_MS (10 min)', async () => {
      const { child, manager, setTimeoutSpy } = await setup({
        queueTimeoutMs: undefined,
      });

      const outcome = track(manager.embed(embedPayload));

      expect(AI_PROCESS_QUEUE_TIMEOUT_MS).toBe(10 * 60_000);
      expect(scheduledDelays(setTimeoutSpy)).toEqual([
        AI_PROCESS_QUEUE_TIMEOUT_MS,
      ]);
      const request = postedOf(child, 'embed');
      child.emitMessage({
        id: request.id,
        success: true,
        result: { data: [1] },
      });
      await expect(outcome.result).resolves.toBe('resolved');
    });

    it('does not time out a queued request at the execution timeout — only at the backstop', async () => {
      const { manager, setTimeoutSpy } = await setup();

      const outcome = track(manager.embed(embedPayload));

      expect(scheduledDelays(setTimeoutSpy)).toEqual([QUEUE_TIMEOUT_MS]);
      await advance(QUEUE_TIMEOUT_MS - 1);
      expect(outcome.settled).toBe(false);

      await advance(1);
      expect(outcome.settled).toBe(true);
      await expect(outcome.result).resolves.toBe(
        'AI process queue timeout (embed)'
      );
      expect(vi.getTimerCount()).toBe(0);
    });

    it('applies the per-type execution timeout once the child reports started', async () => {
      const { child, manager, setTimeoutSpy } = await setup();

      const outcome = track(manager.embed(embedPayload));
      const request = postedOf(child, 'embed');
      // Waits most of the backstop in the queue, then starts.
      await advance(QUEUE_TIMEOUT_MS - 10);
      child.emitMessage({ id: request.id, started: true });

      expect(scheduledDelays(setTimeoutSpy)).toEqual([
        QUEUE_TIMEOUT_MS,
        EMBED_TIMEOUT_MS,
      ]);
      // The backstop is cleared, not left racing the execution timer.
      expect(vi.getTimerCount()).toBe(1);
      await advance(EMBED_TIMEOUT_MS - 1);
      expect(outcome.settled).toBe(false);

      await advance(1);
      expect(outcome.settled).toBe(true);
      await expect(outcome.result).resolves.toBe('AI process timeout (embed)');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('clears whichever timer is active when the reply arrives', async () => {
      const { child, manager } = await setup();

      const queuedReply = track(manager.embed(embedPayload));
      const startedReply = track(manager.embed(embedPayload));
      const [queuedReq, startedReq] = child.posted.filter(
        (m) => m.type === 'embed'
      );
      child.emitMessage({ id: startedReq!.id, started: true });
      expect(vi.getTimerCount()).toBe(2);

      child.emitMessage({
        id: queuedReq!.id,
        success: true,
        result: { data: [1] },
      });
      child.emitMessage({
        id: startedReq!.id,
        success: true,
        result: { data: [2] },
      });

      await expect(queuedReply.result).resolves.toBe('resolved');
      await expect(startedReply.result).resolves.toBe('resolved');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('ignores started for an unknown or expired id, a duplicate started, and ping', async () => {
      const { child, manager, setTimeoutSpy } = await setup({
        queueTimeoutMs: 50,
      });

      child.emitMessage({ id: 'not-a-pending-request', started: true });
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);

      const expired = track(manager.embed(embedPayload));
      const expiredReq = postedOf(child, 'embed');
      await advance(50);
      await expect(expired.result).resolves.toBe(
        'AI process queue timeout (embed)'
      );
      child.emitMessage({ id: expiredReq.id, started: true });
      expect(vi.getTimerCount()).toBe(0);

      setTimeoutSpy.mockClear();
      const running = track(manager.embed(embedPayload));
      const runningReq = child.posted.filter((m) => m.type === 'embed')[1]!;
      child.emitMessage({ id: runningReq.id, started: true });
      await advance(EMBED_TIMEOUT_MS - 1);
      // A duplicate notice must not re-arm (and so extend) the deadline.
      child.emitMessage({ id: runningReq.id, started: true });
      expect(scheduledDelays(setTimeoutSpy)).toEqual([50, EMBED_TIMEOUT_MS]);
      await advance(1);
      await expect(running.result).resolves.toBe('AI process timeout (embed)');
    });

    it('keeps the ping deadline armed from the start and ignores started for ping', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const setTimeoutSpy = spyOnSetTimeout();
      const child = new FakeChild();
      const manager = new AIProcessManager({
        fork: () => child,
        modulePath: '/virtual/aiProcess.js',
        pingTimeoutMs: 30,
        queueTimeoutMs: QUEUE_TIMEOUT_MS,
      });

      const spawned = track(manager.spawn());
      const ping = postedOf(child, 'ping');
      // Ping is off the child's queue: no backstop, its own deadline at once.
      expect(scheduledDelays(setTimeoutSpy)).toEqual([30]);
      await advance(20);
      // A stray started for ping must not restart its deadline.
      child.emitMessage({ id: ping.id, started: true });
      await advance(10);

      expect(spawned.settled).toBe(true);
      await expect(spawned.result).resolves.toBe('AI process timeout (ping)');
      expect(child.killed).toBe(true);
    });

    it.each(['exit', 'shutdown'] as const)(
      'on %s rejects every pending request and clears both the backstop and execution timers',
      async (ending) => {
        const { child, manager } = await setup({ maxRestarts: 0 });

        const running = track(manager.embed(embedPayload));
        const queued = track(manager.embed(embedPayload));
        const [runningReq] = child.posted.filter((m) => m.type === 'embed');
        child.emitMessage({ id: runningReq!.id, started: true });
        expect(vi.getTimerCount()).toBe(2);

        if (ending === 'exit') {
          child.emitExit(1);
        } else {
          await manager.shutdown();
        }

        const expected =
          ending === 'exit' ? 'AI process exited' : 'AI process shut down';
        await expect(running.result).resolves.toBe(expected);
        await expect(queued.result).resolves.toBe(expected);
        expect(vi.getTimerCount()).toBe(0);
      }
    );
  });

  describe('isAIProcessStartedNotice', () => {
    it.each([
      ['a started notice', { id: 'r1', started: true }, true],
      ['a success reply', { id: 'r1', success: true, result: 1 }, false],
      ['started not literally true', { id: 'r1', started: 'yes' }, false],
      ['a notice without an id', { started: true }, false],
      ['a non-string id', { id: 7, started: true }, false],
      ['null', null, false],
      ['a string', 'started', false],
    ])('%s → %s', (_label, message, expected) => {
      expect(isAIProcessStartedNotice(message)).toBe(expected);
    });
  });
});
