// SPDX-License-Identifier: EUPL-1.2
/**
 * macOS extension bridge lifecycle — Epic 64.
 *
 * The behaviours worth pinning: the bridge never throws into app startup, the
 * socket is idempotent, and a failure to open it is a degraded mode rather
 * than a boot failure.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const socketInstances: Array<{
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  isListening: boolean;
  socketPath: string | null;
}> = [];
let nextStartResult = true;

vi.mock('../../../../src/electron/main/ExtensionIntentSocketServer', () => ({
  ExtensionIntentSocketServer: class {
    isListening = false;
    socketPath: string | null = null;
    start = vi.fn(async () => {
      this.isListening = nextStartResult;
      this.socketPath = nextStartResult ? '/tmp/pf/electron.sock' : null;
      return nextStartResult;
    });
    stop = vi.fn(async () => {
      this.isListening = false;
      this.socketPath = null;
    });

    constructor() {
      socketInstances.push(this as never);
    }
  },
}));

const ensureBrokerRegistered = vi.fn(async () => 'enabled');
vi.mock('../../../../src/electron/main/SMAppServiceRegistration', () => ({
  ensureBrokerRegistered: (...args: unknown[]) =>
    ensureBrokerRegistered(...(args as [])),
}));

import {
  getMacosExtensionSocketServer,
  startMacosExtensionBridge,
  stopMacosExtensionBridge,
} from '../../../../src/electron/main/macosExtensionBridge';

const services = {
  kgEntityService: {},
  kgSearchService: {},
  observationRepository: null,
} as never;

const originalPlatform = process.platform;
function setPlatform(value: string) {
  Object.defineProperty(process, 'platform', { value, configurable: true });
}

describe('macosExtensionBridge', () => {
  beforeEach(async () => {
    await stopMacosExtensionBridge();
    socketInstances.length = 0;
    nextStartResult = true;
    ensureBrokerRegistered.mockClear();
    ensureBrokerRegistered.mockResolvedValue('enabled');
    setPlatform('darwin');
  });

  afterEach(async () => {
    await stopMacosExtensionBridge();
    setPlatform(originalPlatform);
  });

  it('registers the launchd agent and opens the socket', async () => {
    const status = await startMacosExtensionBridge(services);

    expect(ensureBrokerRegistered).toHaveBeenCalledTimes(1);
    expect(status).toEqual({
      socketListening: true,
      socketPath: '/tmp/pf/electron.sock',
      registration: 'enabled',
    });
    expect(socketInstances).toHaveLength(1);
  });

  it('is idempotent — a second start does not re-open the socket', async () => {
    await startMacosExtensionBridge(services);
    const status = await startMacosExtensionBridge(services);

    expect(socketInstances).toHaveLength(1);
    expect(socketInstances[0].start).toHaveBeenCalledTimes(1);
    expect(status.socketListening).toBe(true);
  });

  it('reports a degraded bridge instead of throwing when the socket cannot bind', async () => {
    nextStartResult = false;

    const status = await startMacosExtensionBridge(services);

    expect(status.socketListening).toBe(false);
    expect(status.socketPath).toBeNull();
  });

  it('still opens the socket when the launchd registration is unknown', async () => {
    ensureBrokerRegistered.mockResolvedValue('unknown');

    const status = await startMacosExtensionBridge(services);

    expect(status.registration).toBe('unknown');
    expect(status.socketListening).toBe(true);
  });

  it('skips everything on non-macOS platforms', async () => {
    setPlatform('linux');

    const status = await startMacosExtensionBridge(services);

    expect(status).toEqual({
      socketListening: false,
      socketPath: null,
      registration: 'skipped',
    });
    expect(ensureBrokerRegistered).not.toHaveBeenCalled();
    expect(socketInstances).toHaveLength(0);
  });

  it('stop closes the socket and releases the instance', async () => {
    await startMacosExtensionBridge(services);
    const instance = socketInstances[0];

    await stopMacosExtensionBridge();

    expect(instance.stop).toHaveBeenCalledTimes(1);
    expect(getMacosExtensionSocketServer()).toBeNull();
  });

  it('stop is a no-op when the bridge never started', async () => {
    await expect(stopMacosExtensionBridge()).resolves.toBeUndefined();
    expect(socketInstances).toHaveLength(0);
  });
});
