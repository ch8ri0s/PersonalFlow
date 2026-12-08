// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 — AD-31 / AD-20 release gate: with the hidden-sources list
 * active, booting the real handler registration registers no IPC channel
 * family of a hidden source, and the real `PluginRegistry` with the real
 * plugin classes runs no hidden plugin's `onLoad`. (That the composition root
 * hands the registry `HIDDEN_SOURCES` is pinned in
 * `integration-services.registration.test.ts`.)
 *
 * Real handler modules and a real `IPCHandlerFactory` run here (only
 * `electron` is stubbed), so the channel list is what production registers.
 * Negative control: with the list switched off, the hidden families appear,
 * which proves the assertion is not vacuous.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: Object.assign(vi.fn(), { getAllWindows: () => [] }),
  WebContentsView: vi.fn(),
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
    on: vi.fn(),
  },
  app: {
    isPackaged: false,
    getVersion: vi.fn(() => '1.0.0'),
    getPath: vi.fn(() => '/tmp'),
    getAppPath: vi.fn(() => '/tmp'),
    getName: vi.fn(() => 'PersonalFlow'),
    isReady: vi.fn(() => false),
    whenReady: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
    removeListener: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(false),
    encryptString: vi.fn(),
    decryptString: vi.fn(),
    getSelectedStorageBackend: vi.fn().mockReturnValue('unknown'),
  },
  shell: { openExternal: vi.fn(), openPath: vi.fn() },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
  },
  session: { fromPartition: vi.fn(() => ({})) },
}));

vi.mock('../../../src/utils/userSessionManager', () => ({
  userSessionManager: {
    getCurrentUserId: vi.fn(() => 'user-1'),
    initializeCurrentUser: vi.fn(),
  },
}));

vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

import {
  DEFAULT_HIDDEN_SOURCES,
  resetHiddenSources,
  setHiddenSources,
} from '../../helpers/hiddenSourcesMock';
import {
  registerHandlersWithFactory,
  shutdownHandlers,
  getHandlerMetrics,
} from '../../../src/electron/handlers/registerHandlers';
import { PluginRegistry } from '../../../src/plugins/core/PluginRegistry';
import { GmailPlugin } from '../../../src/plugins/gmail/index';
import { LinkedInPlugin } from '../../../src/plugins/linkedin/index';
import { CalendarPlugin } from '../../../src/plugins/calendar/index';
import { OutlookPlugin } from '../../../src/plugins/outlook/index';
import { AppleContactsPlugin } from '../../../src/plugins/apple-contacts/index';
import type { PluginContext } from '../../../src/plugins/core/types';

/** A channel belongs to a hidden family when it names a hidden source anywhere
 * (`gmail:*`, `datasource:gmail:*`, `kg:linkedin-tab:*`, `outlook:*`, ...) or
 * is the email/calendar tag workflow, which reads only hidden sources. */
const HIDDEN_FAMILY = /gmail|linkedin|calendar|outlook/i;
const HIDDEN_EXACT = new Set(['kg:workflow:runEmailTagExtraction']);

function hiddenChannels(channels: readonly string[]): string[] {
  return channels.filter(
    (channel) => HIDDEN_FAMILY.test(channel) || HIDDEN_EXACT.has(channel)
  );
}

/** A db stub so the handler groups gated on `services.db` register too. */
function stubDb() {
  const statement = {
    run: vi.fn(() => ({ changes: 0 })),
    get: vi.fn(() => undefined),
    all: vi.fn(() => []),
  };
  return {
    prepare: vi.fn(() => statement),
    exec: vi.fn(),
    get: vi.fn(() => undefined),
    all: vi.fn(() => []),
    run: vi.fn(() => ({ changes: 0 })),
    isConnected: () => true,
    transaction: (fn: (...args: unknown[]) => unknown) => fn,
  };
}

async function bootHandlers(db: unknown = null): Promise<string[]> {
  await registerHandlersWithFactory(
    { kgUserService: null, db } as never,
    { isDestroyed: () => false, webContents: { send: vi.fn() } } as never
  );
  const channels = getHandlerMetrics().registeredChannels as string[];
  await shutdownHandlers();
  return channels;
}

describe('hidden sources — core handler boot (AD-31, AD-20)', () => {
  afterEach(() => {
    resetHiddenSources();
  });

  it('registers no hidden channel family with the list active', async () => {
    setHiddenSources(DEFAULT_HIDDEN_SOURCES);
    const channels = await bootHandlers();

    // Positive control: the boot really registered the core surface.
    expect(channels).toContain('kg:entity:get');
    expect(channels.length).toBeGreaterThan(50);
    expect(hiddenChannels(channels)).toEqual([]);
  });

  it('registers no hidden channel family with a db, so db-gated groups register too', async () => {
    setHiddenSources(DEFAULT_HIDDEN_SOURCES);
    const withoutDb = await bootHandlers();
    const channels = await bootHandlers(stubDb());

    expect(channels.length).toBeGreaterThan(withoutDb.length);
    expect(hiddenChannels(channels)).toEqual([]);
  });

  it('registers the hidden families when the list is inactive (negative control)', async () => {
    setHiddenSources([]);
    const channels = await bootHandlers();

    expect(channels).toContain('kg:workflow:runEmailTagExtraction');
    expect(channels.some((c) => c.startsWith('kg:linkedin-tab:'))).toBe(true);
  });
});

describe('hidden sources — plugin boot (AD-31)', () => {
  const plugins = [
    new GmailPlugin(),
    new LinkedInPlugin(),
    new AppleContactsPlugin(),
    new CalendarPlugin(),
    new OutlookPlugin(),
  ];

  beforeEach(() => {
    for (const plugin of plugins) {
      vi.spyOn(plugin, 'onLoad').mockResolvedValue(undefined);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function boot(hidden: readonly string[]) {
    const registry = new PluginRegistry({ hidden });
    for (const plugin of plugins) registry.register(plugin);
    const contextFactory = vi.fn(
      () =>
        ({
          // A stored override must not matter: every plugin says "enabled".
          settings: { get: vi.fn().mockResolvedValue(true), set: vi.fn() },
        }) as unknown as PluginContext
    );
    await registry.loadAll(contextFactory);
    return { registry, contextFactory };
  }

  it('never calls onLoad or builds a context for a hidden plugin', async () => {
    const { registry, contextFactory } = await boot(DEFAULT_HIDDEN_SOURCES);

    for (const plugin of plugins) {
      const hidden = DEFAULT_HIDDEN_SOURCES.includes(plugin.name);
      expect(plugin.onLoad).toHaveBeenCalledTimes(hidden ? 0 : 1);
      expect(registry.getPlugin(plugin.name)?.status).toBe(
        hidden ? 'hidden' : 'loaded'
      );
    }
    expect(contextFactory.mock.calls.map(([name]) => name)).toEqual([
      'apple-contacts',
    ]);
  });

  it('loads every plugin with the list inactive (negative control)', async () => {
    await boot([]);
    for (const plugin of plugins) {
      expect(plugin.onLoad).toHaveBeenCalledTimes(1);
    }
  });
});
