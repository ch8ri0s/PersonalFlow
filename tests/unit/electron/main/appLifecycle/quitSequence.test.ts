// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — the ordered quit steps: the quitting flag first, the
 * synchronous ledger shutdown before every other step (inside the
 * synchronous part of `before-quit`), and the ledger stop awaited before
 * `shutdownServices`.
 */
import { describe, it, expect, vi } from 'vitest';

const log = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('../../../../../src/utils/logger', () => ({ logger: log }));
import {
  createQuitSequence,
  type QuitSequenceOptions,
} from '../../../../../src/electron/main/appLifecycle/quitSequence';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function sequence(log: string[], overrides: Partial<QuitSequenceOptions> = {}) {
  return createQuitSequence({
    beginAppQuit: () => log.push('flag'),
    ledgerShutdownSync: () => log.push('ledger sync'),
    stopLedger: async () => {
      log.push('ledger stop');
    },
    steps: [
      { name: 'oauth', run: () => log.push('oauth') },
      {
        name: 'bridge',
        run: async () => {
          log.push('bridge');
        },
      },
    ],
    shutdownServices: async () => {
      log.push('services');
    },
    onError: (step) => log.push(`error:${step}`),
    ...overrides,
  });
}

describe('quitSequence (Story 70.6)', () => {
  it('flag, then ledger sync, then the ledger stop starts — all synchronously', () => {
    const log: string[] = [];
    void sequence(log).run();
    expect(log.slice(0, 4)).toEqual([
      'flag',
      'ledger sync',
      'ledger stop',
      'oauth',
    ]);
  });

  it('runs the steps in order and awaits the ledger stop before shutdownServices', async () => {
    const log: string[] = [];
    const ledger = deferred();
    const run = sequence(log, {
      stopLedger: async () => {
        log.push('ledger stop');
        await ledger.promise;
        log.push('ledger stopped');
      },
    }).run();
    await new Promise((resolve) => setImmediate(resolve));
    expect(log).not.toContain('services');
    ledger.resolve();
    await run;
    expect(log).toEqual([
      'flag',
      'ledger sync',
      'ledger stop',
      'oauth',
      'bridge',
      'ledger stopped',
      'services',
    ]);
  });

  it('a throwing or rejecting step is reported and the sequence goes on', async () => {
    const log: string[] = [];
    await sequence(log, {
      ledgerShutdownSync: () => {
        throw new Error('fs');
      },
      stopLedger: () => Promise.reject(new Error('socket')),
      steps: [
        {
          name: 'handlers',
          run: () => {
            throw new Error('boom');
          },
        },
      ],
    }).run();
    expect(log).toEqual([
      'flag',
      'error:agent ledger files',
      'error:handlers',
      'error:agent ledger stop',
      'services',
    ]);
  });

  it('runs once: a second before-quit returns the same run', async () => {
    const log: string[] = [];
    const quit = sequence(log);
    const first = quit.run();
    expect(quit.run()).toBe(first);
    await first;
    expect(log.filter((entry) => entry === 'flag')).toHaveLength(1);
  });

  it('without onError, a failed step is logged with its name and message only', async () => {
    await createQuitSequence({
      beginAppQuit: () => undefined,
      ledgerShutdownSync: () => undefined,
      stopLedger: async () => undefined,
      steps: [
        {
          name: 'handlers',
          run: () => {
            throw new Error('boom');
          },
        },
        {
          name: 'bridge',
          run: () => Promise.reject('closed'),
        },
      ],
      shutdownServices: async () => undefined,
    }).run();
    expect(log.error).toHaveBeenCalledWith('Error during quit: handlers', {
      error: 'boom',
    });
    expect(log.error).toHaveBeenCalledWith('Error during quit: bridge', {
      error: 'closed',
    });
  });
});
