// SPDX-License-Identifier: EUPL-1.2
/**
 * subscribeWindowFocus — Story 54.5 host side of `ElectronAccess.onWindowFocus`:
 * listens to `browser-window-focus`, the unsubscribe detaches the listener,
 * and an unsubscribe called before the lazy Electron import settles still
 * means the callback never fires.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

const fakeApp = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { EventEmitter: Emitter } =
    require('node:events') as typeof import('node:events');
  // Module-load code elsewhere in the import graph reads these.
  return Object.assign(new Emitter(), {
    isPackaged: false,
    getPath: () => '/tmp/test-userdata',
    getAppPath: () => '/mock-app',
    getVersion: () => '1.0.0',
    getName: () => 'PersonalFlow',
    isReady: () => true,
    whenReady: () => Promise.resolve(),
  });
});

vi.mock('electron', () => ({
  app: fakeApp,
  default: { app: fakeApp },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
  net: { isOnline: () => true },
}));

// The real singleton registers a protocol handler with Electron's `app`.
vi.mock('../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: { getInstance: () => ({}) },
}));

import {
  buildElectronContext,
  isHostComposed,
  setContactWorkflowService,
  subscribeWindowFocus,
} from '../../../../src/electron/initialization/integration-services';

/** Let the lazy `import('electron')` settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('subscribeWindowFocus', () => {
  beforeEach(() => {
    (fakeApp as EventEmitter).removeAllListeners();
  });

  it('calls back on browser-window-focus until unsubscribed', async () => {
    const callback = vi.fn();
    const unsubscribe = subscribeWindowFocus(callback);
    await settle();

    fakeApp.emit('browser-window-focus');
    expect(callback).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(fakeApp.listenerCount('browser-window-focus')).toBe(0);
    fakeApp.emit('browser-window-focus');
    expect(callback).toHaveBeenCalledTimes(1);
    unsubscribe(); // idempotent
  });

  it('never attaches when unsubscribed before the import settles', async () => {
    const callback = vi.fn();
    const unsubscribe = subscribeWindowFocus(callback);
    unsubscribe();
    await settle();

    expect(fakeApp.listenerCount('browser-window-focus')).toBe(0);
    fakeApp.emit('browser-window-focus');
    expect(callback).not.toHaveBeenCalled();
  });

  it('holds focus events back until the host reports ready', async () => {
    let ready = false;
    const callback = vi.fn();
    const unsubscribe = subscribeWindowFocus(callback, () => ready);
    await settle();

    fakeApp.emit('browser-window-focus');
    expect(callback).not.toHaveBeenCalled();
    ready = true;
    fakeApp.emit('browser-window-focus');
    expect(callback).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe('buildElectronContext — electron.onWindowFocus (Story 54.5)', () => {
  it('delivers focus only once the contact workflow is composed', async () => {
    const ctx = buildElectronContext('calendar', {
      kgEntityService: {} as never,
      kgRelationshipService: {} as never,
      kgSearchService: {} as never,
      kgSettingsService: {} as never,
      transactionManager: {} as never,
      suggestionRepository: {} as never,
      activityRegistryService: null,
      auditLogService: null,
      consentService: {} as never,
      db: null as never,
      pluginRegistry: {} as never,
    });
    const callback = vi.fn();
    const unsubscribe = ctx.electron.onWindowFocus(callback);
    await settle();

    expect(isHostComposed()).toBe(false);
    fakeApp.emit('browser-window-focus');
    expect(callback).not.toHaveBeenCalled();

    setContactWorkflowService({} as never);
    expect(isHostComposed()).toBe(true);
    fakeApp.emit('browser-window-focus');
    expect(callback).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(fakeApp.listenerCount('browser-window-focus')).toBe(0);
  });
});
