// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-260 -- `AppleChangeHistoryBridge.stopWatching()` stops the native
 * CNContactStoreDidChange observer without `disable()`'s teardown: the
 * `changed` listeners stay attached and a later `enable()` resumes the watch.
 *
 * The real bridge class runs over a scripted fake helper process
 * (`node:child_process` spawn is mocked), so no native binary is spawned.
 */
import { EventEmitter } from 'node:events';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

interface FakeChild extends EventEmitter {
  stdin: { write: ReturnType<typeof vi.fn> };
  stdout: EventEmitter;
  stderr: EventEmitter;
  kill: ReturnType<typeof vi.fn>;
  methods: string[];
}

const harness = vi.hoisted(() => ({
  children: [] as unknown[],
  /** Methods the fake helper answers with an error instead of success. */
  failing: new Set<string>(),
  /** Methods the fake helper never answers. */
  silent: new Set<string>(),
}));

vi.mock('node:child_process', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  return {
    spawn: vi.fn(() => {
      const child = new Emitter() as FakeChild;
      child.stdout = new Emitter();
      child.stderr = new Emitter();
      child.kill = vi.fn();
      child.methods = [];
      child.stdin = {
        write: vi.fn((json: string) => {
          const request = JSON.parse(json) as { id: string; method: string };
          child.methods.push(request.method);
          if (harness.silent.has(request.method)) return true;
          const ok = !harness.failing.has(request.method);
          const reply = ok
            ? { id: request.id, success: true, data: {} }
            : { id: request.id, success: false, error: 'unwatch failed' };
          queueMicrotask(() =>
            child.stdout.emit('data', Buffer.from(JSON.stringify(reply) + '\n'))
          );
          return true;
        }),
      };
      harness.children.push(child);
      return child;
    }),
  };
});
vi.mock('node:fs', () => ({
  default: { existsSync: vi.fn(() => true), chmodSync: vi.fn() },
}));

import { AppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge';

const originalPlatform = process.platform;

function child(index: number): FakeChild {
  return harness.children[index] as FakeChild;
}

/** How `promise` stands after `ms`: its value, its error message, or
 * 'still pending'. */
async function settledWithin(
  promise: Promise<unknown>,
  ms = 50
): Promise<unknown> {
  return Promise.race([
    promise.then(
      () => 'resolved',
      (error: Error) => error.message
    ),
    new Promise((resolve) => setTimeout(() => resolve('still pending'), ms)),
  ]);
}

function notifyChanged(from: FakeChild): void {
  from.stdout.emit(
    'data',
    Buffer.from(JSON.stringify({ notification: 'changed' }) + '\n')
  );
}

describe('AppleChangeHistoryBridge.stopWatching (DW-260)', () => {
  beforeEach(() => {
    harness.children.length = 0;
    harness.failing.clear();
    harness.silent.clear();
    Object.defineProperty(process, 'platform', {
      value: 'darwin',
      writable: true,
      configurable: true,
    });
  });
  afterEach(() => {
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  it('sends unwatchChanges, keeps the helper and every changed listener, and enable() resumes on the same helper', async () => {
    const bridge = new AppleChangeHistoryBridge();
    const listener = vi.fn();
    bridge.on('changed', listener);
    await bridge.enable();

    await bridge.stopWatching();

    expect(child(0).methods).toEqual([
      'authorize',
      'watchChanges',
      'unwatchChanges',
    ]);
    expect(child(0).kill).not.toHaveBeenCalled();
    expect(bridge.listenerCount('changed')).toBe(1);

    await bridge.enable();
    expect(harness.children).toHaveLength(1);
    notifyChanged(child(0));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when the watch is not running', async () => {
    const bridge = new AppleChangeHistoryBridge();

    await bridge.stopWatching();
    expect(harness.children).toHaveLength(0);

    await bridge.enable();
    await bridge.stopWatching();
    await bridge.stopWatching();
    expect(child(0).methods.filter((m) => m === 'unwatchChanges')).toHaveLength(
      1
    );
  });

  it('kills the helper when unwatchChanges fails, keeps the listeners, and the next enable() respawns it', async () => {
    const bridge = new AppleChangeHistoryBridge();
    const listener = vi.fn();
    bridge.on('changed', listener);
    await bridge.enable();
    harness.failing.add('unwatchChanges');

    await expect(bridge.stopWatching()).resolves.toBeUndefined();

    expect(child(0).kill).toHaveBeenCalledTimes(1);
    expect(bridge.listenerCount('changed')).toBe(1);

    harness.failing.clear();
    await bridge.enable();
    expect(harness.children).toHaveLength(2);
    expect(child(1).methods).toEqual(['authorize', 'watchChanges']);
  });

  it('a killed helper that exits or pings later cannot disturb its successor', async () => {
    const bridge = new AppleChangeHistoryBridge();
    const listener = vi.fn();
    bridge.on('changed', listener);
    await bridge.enable();
    harness.failing.add('unwatchChanges');
    await bridge.stopWatching();
    harness.failing.clear();
    await bridge.enable();

    // The old helper's late notification and exit are ignored...
    notifyChanged(child(0));
    child(0).emit('exit', null, 'SIGTERM');
    expect(listener).not.toHaveBeenCalled();

    // ...so the successor still answers calls and pings.
    await bridge.stopWatching();
    expect(child(1).methods).toEqual([
      'authorize',
      'watchChanges',
      'unwatchChanges',
    ]);
    notifyChanged(child(1));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('disable() still tears down the helper and the listeners', async () => {
    const bridge = new AppleChangeHistoryBridge();
    bridge.on('changed', vi.fn());
    await bridge.enable();

    await bridge.disable();

    expect(child(0).kill).toHaveBeenCalledTimes(1);
    expect(bridge.listenerCount('changed')).toBe(0);
  });

  it('a killed helper fails its in-flight calls at once instead of at their 30s timeout', async () => {
    const bridge = new AppleChangeHistoryBridge();
    await bridge.enable();
    harness.silent.add('getChangeHistory');
    const inFlight = bridge.getChanges();
    inFlight.catch(() => undefined);

    await bridge.disable();

    expect(await settledWithin(inFlight)).toBe('ContactsHelper stopped');
  });

  it("a killed helper's half-read output cannot corrupt its successor's first reply", async () => {
    const bridge = new AppleChangeHistoryBridge();
    await bridge.enable();
    await bridge.stopWatching();
    child(0).stdout.emit('data', Buffer.from('{"id":"stale",'));

    await bridge.disable();

    expect(await settledWithin(bridge.enable())).toBe('resolved');
    expect(harness.children).toHaveLength(2);
  });
});
