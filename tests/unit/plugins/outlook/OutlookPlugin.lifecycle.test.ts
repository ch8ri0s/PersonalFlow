// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookPlugin lifecycle — Story 54.1: onLoad wiring, completion broadcast,
 * rollback on partial load, onUnload, keychain-aware healthCheck.
 *
 * The real OutlookOAuthService / connector / handlers / activation-consent
 * gate run against a mocked PluginContext (mirrors `createMockElectronContext`
 * in the Gmail tests).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  OUTLOOK_OAUTH_COMPLETED_EVENT,
  OUTLOOK_SYNC_PROGRESS_EVENT,
  OutlookPlugin,
} from '../../../../src/plugins/outlook/index';
import { OUTLOOK_AUTO_SYNC_INTERVAL_MS } from '../../../../src/plugins/outlook/sync/OutlookAutoSyncScheduler';
import type { PluginContext } from '../../../../src/plugins/core/types';
import { OUTLOOK_OAUTH_COMPLETED_EVENT as SHARED_COMPLETED_EVENT } from '../../../../src/shared/ipcChannelAllowlist';

const KEYCHAIN_SERVICE = 'personalflow-outlook-oauth';

type CallbackHandler = (data: { code: string; state: string }) => Promise<void>;

interface ContextOptions {
  clientId?: string;
  /** The `outlook` Consent record `getConsent` returns. */
  consent?: { granted: boolean; revoked_at?: string | null };
  /** Story 54.2 — the host-composed contact sync (null when unwired). */
  contactSync?: PluginContext['contactSync'];
  /** Story 54.3 — values the plugin-scoped `ctx.settings.get` returns. */
  pluginSettings?: Record<string, string>;
}

const GRANTED = { granted: true, revoked_at: null };

function createMockElectronContext(options: ContextOptions = {}) {
  const clientId = 'clientId' in options ? options.clientId : 'client-123';
  const keychain = new Map<string, string>();
  const entities = new Map<
    string,
    { id: string; properties: Record<string, unknown> }
  >();
  const callbacks = new Map<string, CallbackHandler>();
  const registeredChannels = new Set<string>();
  const focusListeners = new Set<() => void>();

  const ipcFactory = {
    register: vi.fn((config: { channel: string }) => {
      registeredChannels.add(config.channel);
    }),
    unregister: vi.fn((channel: string) => {
      registeredChannels.delete(channel);
    }),
  };
  const connectorRegistry = { register: vi.fn(), unregister: vi.fn() };
  const entityService = {
    queryEntities: vi.fn(async () => ({
      success: true,
      data: { entities: [...entities.values()] },
    })),
    createEntity: vi.fn(
      async (_type: string, properties: Record<string, unknown>) => {
        const entity = { id: 'int-1', properties: { ...properties } };
        entities.set(entity.id, entity);
        return { success: true, data: entity };
      }
    ),
    updateEntity: vi.fn(
      async (id: string, properties: Record<string, unknown>) => {
        const entity = entities.get(id)!;
        entity.properties = { ...entity.properties, ...properties };
        return { success: true, data: entity };
      }
    ),
  };
  const secureStorage = {
    getPassword: vi.fn(
      async (s: string, a: string) => keychain.get(`${s}:${a}`) ?? null
    ),
    setPassword: vi.fn(async (s: string, a: string, p: string) => {
      keychain.set(`${s}:${a}`, p);
    }),
    deletePassword: vi.fn(async (s: string, a: string) =>
      keychain.delete(`${s}:${a}`)
    ),
  };
  const oauth = {
    startLoopbackServer: vi
      .fn()
      .mockResolvedValue('http://127.0.0.1:50999/callback'),
    registerCallback: vi.fn((state: string, handler: CallbackHandler) => {
      callbacks.set(state, handler);
    }),
    unregisterCallback: vi.fn((state: string) => {
      callbacks.delete(state);
    }),
    stopLoopbackServer: vi.fn(),
    registerLinkedinImportHandler: vi.fn(),
    clearLinkedinImportHandler: vi.fn(),
  };
  const electron = {
    openExternalUrl: vi.fn().mockResolvedValue(undefined),
    openPath: vi.fn(),
    getResourcePath: vi.fn(),
    sendToRenderer: vi.fn().mockResolvedValue(undefined),
    onWindowFocus: vi.fn((callback: () => void) => {
      focusListeners.add(callback);
      return () => {
        focusListeners.delete(callback);
      };
    }),
  };
  const secureConfig = {
    getOAuthCredential: vi.fn(async (_p: string, key: string) =>
      key === 'client_id' ? clientId : undefined
    ),
  };
  // Sealed backfill + the scripted `outlook` consent record.
  const settingsService = {
    getSetting: vi.fn(async () => ({ success: true, data: true })),
  };
  const consentService = {
    getConsent: vi.fn(async () => ({
      success: true,
      data: options.consent ?? GRANTED,
    })),
  };

  const ctx = {
    entityService,
    relationshipService: {},
    searchService: {},
    transactionManager: {},
    settings: {
      get: vi.fn(async (key: string) => options.pluginSettings?.[key] ?? null),
      set: vi.fn(),
    },
    ipcFactory,
    settingsService,
    suggestionRepository: {},
    auditLogService: null,
    consentService,
    activityRegistryService: null,
    db: {},
    connectorRegistry,
    secureStorage,
    contactWorkflowService: {},
    oauth,
    httpServer: {},
    electron,
    secureConfig,
    captureReconciler: null,
    contactSync: options.contactSync ?? null,
    onEntityChange: vi.fn(() => () => {}),
  } as unknown as PluginContext;

  return {
    ctx,
    keychain,
    entities,
    callbacks,
    registeredChannels,
    focusListeners,
    ipcFactory,
    connectorRegistry,
    electron,
    entityService,
    oauth,
    settingsService,
    consentService,
  };
}

type MockContext = ReturnType<typeof createMockElectronContext>;

/** Invoke a registered outlook channel handler; returns its full result. */
async function invokeChannel(
  m: MockContext,
  channel: string,
  params: unknown = {}
): Promise<{ success: boolean; data?: any; error?: string; code?: string }> {
  const config = m.ipcFactory.register.mock.calls.find(
    ([c]) => c.channel === channel
  )![0] as unknown as {
    handler: (params: unknown) => Promise<{
      success: boolean;
      data?: any;
      error?: string;
      code?: string;
    }>;
  };
  return config.handler(params);
}

/** Invoke the registered `outlook:startOAuth` handler; returns its data. */
async function startViaChannel(m: MockContext): Promise<{ state: string }> {
  return (await invokeChannel(m, 'outlook:startOAuth')).data;
}

function routeFetch(): void {
  global.fetch = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes('/oauth2/v2.0/token')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'at',
          refresh_token: 'rt',
          expires_in: 3600,
        }),
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 'u-1', mail: 'ada@contoso.com' }),
    } as Response;
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  vi.clearAllMocks();
});

const OUTLOOK_CHANNELS = [
  'outlook:disconnect',
  'outlook:getAppRegistration',
  'outlook:getStatus',
  'outlook:getSyncHealth',
  'outlook:getSyncStatus',
  'outlook:setAppRegistration',
  'outlook:startOAuth',
  'outlook:sync',
];

describe('OutlookPlugin.onLoad', () => {
  it('registers the connector and the eight outlook channels', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();

    await plugin.onLoad(m.ctx);

    expect(plugin.name).toBe('outlook');
    expect(m.connectorRegistry.register).toHaveBeenCalledTimes(1);
    expect(m.connectorRegistry.register.mock.calls[0][0].metadata.name).toBe(
      'outlook'
    );
    expect([...m.registeredChannels].sort()).toEqual(OUTLOOK_CHANNELS);
  });

  it('forwards a loopback completion to the renderer as outlook:oauth:completed', async () => {
    routeFetch();
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);

    const data = await startViaChannel(m);
    await m.callbacks.get(data.state)!({ code: 'c', state: data.state });

    expect(OUTLOOK_OAUTH_COMPLETED_EVENT).toBe('outlook:oauth:completed');
    expect(OUTLOOK_OAUTH_COMPLETED_EVENT).toBe(SHARED_COMPLETED_EVENT);
    expect(m.electron.sendToRenderer).toHaveBeenCalledWith(
      'outlook:oauth:completed',
      {
        integration_id: 'int-1',
        email: 'ada@contoso.com',
        oauth_state: data.state,
      }
    );
  });

  it('logs (does not throw) when the renderer broadcast fails', async () => {
    routeFetch();
    const m = createMockElectronContext();
    m.electron.sendToRenderer.mockRejectedValueOnce(new Error('no window'));
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    const data = await startViaChannel(m);
    await expect(
      m.callbacks.get(data.state)!({ code: 'c', state: data.state })
    ).resolves.toBeUndefined();
  });
});

describe('OutlookPlugin — client id unset', () => {
  it.each([undefined, ''])(
    'client id %p: no connector registered, status configured:false, startOAuth asks for the application ID',
    async (clientId) => {
      const m = createMockElectronContext({ clientId });
      const plugin = new OutlookPlugin();
      await plugin.onLoad(m.ctx);

      expect(m.connectorRegistry.register).not.toHaveBeenCalled();
      expect(m.registeredChannels.size).toBe(OUTLOOK_CHANNELS.length);
      // Sync never reaches Graph or the engine on an unconfigured build.
      expect((await invokeChannel(m, 'outlook:sync')).data).toEqual({
        status: 'skipped',
        reason: 'not_connected',
      });
      expect((await invokeChannel(m, 'outlook:getStatus')).data).toMatchObject({
        configured: false,
        connected: false,
      });
      const start = await invokeChannel(m, 'outlook:startOAuth');
      expect(start.success).toBe(false);
      expect(start.error).toContain('application (client) ID');
      expect(m.oauth.startLoopbackServer).not.toHaveBeenCalled();

      // Unload must not try to unregister a connector it never registered.
      await plugin.onUnload();
      expect(m.connectorRegistry.unregister).not.toHaveBeenCalled();
    }
  );
});

describe('OutlookPlugin — application ID entered at connect time', () => {
  const REGISTRATION = { client_id: '11111111-2222-3333-4444-555555555555' };

  it('registers the connector once the id is saved, and only once', async () => {
    routeFetch();
    const m = createMockElectronContext({ clientId: undefined });
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    expect(m.connectorRegistry.register).not.toHaveBeenCalled();

    const saved = await invokeChannel(
      m,
      'outlook:setAppRegistration',
      REGISTRATION
    );

    expect(saved).toEqual({
      success: true,
      data: { client_id_source: 'user' },
    });
    expect(m.connectorRegistry.register).toHaveBeenCalledTimes(1);
    expect((await invokeChannel(m, 'outlook:getStatus')).data).toMatchObject({
      configured: true,
      connected: false,
    });
    expect((await invokeChannel(m, 'outlook:getAppRegistration')).data).toEqual(
      { client_id_source: 'user', ...REGISTRATION }
    );
    expect((await invokeChannel(m, 'outlook:startOAuth')).success).toBe(true);

    // Saving again must not register a second connector.
    await invokeChannel(m, 'outlook:setAppRegistration', REGISTRATION);
    expect(m.connectorRegistry.register).toHaveBeenCalledTimes(1);

    await plugin.onUnload();
    expect(m.connectorRegistry.unregister).toHaveBeenCalledTimes(1);
  });

  it('registers nothing when the id is refused', async () => {
    const m = createMockElectronContext({ clientId: undefined });
    await new OutlookPlugin().onLoad(m.ctx);

    const refused = await invokeChannel(m, 'outlook:setAppRegistration', {
      client_id: 'not-a-guid',
    });

    expect(refused.success).toBe(false);
    expect(m.connectorRegistry.register).not.toHaveBeenCalled();
  });
});

describe('OutlookPlugin — activation consent', () => {
  it('reads the `outlook` consent through ctx.consentService and allows a granted record', async () => {
    routeFetch();
    const m = createMockElectronContext();
    await new OutlookPlugin().onLoad(m.ctx);

    expect((await invokeChannel(m, 'outlook:startOAuth')).success).toBe(true);
    expect(m.consentService.getConsent).toHaveBeenCalledWith('outlook');
    expect(m.electron.openExternalUrl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['revoked', { granted: false, revoked_at: '2026-10-01T00:00:00.000Z' }],
    ['absent (sealed)', { granted: false, revoked_at: null }],
  ])(
    'a %s consent → CONSENT_REQUIRED, no entity write, no loopback, no browser',
    async (_label, consent) => {
      const m = createMockElectronContext({ consent });
      await new OutlookPlugin().onLoad(m.ctx);

      expect(await invokeChannel(m, 'outlook:startOAuth')).toMatchObject({
        success: false,
        code: 'CONSENT_REQUIRED',
        error: 'Consent for Outlook is missing or has been withdrawn',
      });
      expect(m.entityService.createEntity).not.toHaveBeenCalled();
      expect(m.entityService.updateEntity).not.toHaveBeenCalled();
      expect(m.oauth.startLoopbackServer).not.toHaveBeenCalled();
      expect(m.electron.openExternalUrl).not.toHaveBeenCalled();
    }
  );

  it('an unreadable consent store → CONSENT_UNAVAILABLE', async () => {
    const m = createMockElectronContext();
    m.settingsService.getSetting.mockResolvedValue({
      success: false,
    } as never);
    await new OutlookPlugin().onLoad(m.ctx);

    expect(await invokeChannel(m, 'outlook:startOAuth')).toMatchObject({
      success: false,
      code: 'CONSENT_UNAVAILABLE',
      error: 'Could not verify consent for Outlook',
    });
    expect(m.oauth.startLoopbackServer).not.toHaveBeenCalled();
  });

  it('disconnect leaves the activation consent untouched', async () => {
    const m = createMockElectronContext();
    m.entities.set('int-1', {
      id: 'int-1',
      properties: { provider: 'outlook', status: 'connected' },
    });
    await new OutlookPlugin().onLoad(m.ctx);

    expect((await invokeChannel(m, 'outlook:disconnect')).success).toBe(true);
    expect(m.entities.get('int-1')!.properties.status).toBe('disconnected');
    // The plugin can only READ consent; nothing revokes or rewrites it.
    expect(Object.keys(m.consentService)).toEqual(['getConsent']);
    expect(m.consentService.getConsent).not.toHaveBeenCalled();
    // No Outlook sign-in in flight: the shared loopback is another flow's.
    expect(m.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });
});

describe('OutlookPlugin — contact sync (Story 54.2)', () => {
  function connectedContext(
    contactSync: PluginContext['contactSync'],
    pluginSettings?: Record<string, string>
  ) {
    const m = createMockElectronContext({ contactSync, pluginSettings });
    m.entities.set('int-1', {
      id: 'int-1',
      properties: {
        provider: 'outlook',
        status: 'connected',
        user_id: 'graph-user-1',
      },
    });
    m.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({
        access_token: 'at-live',
        refresh_token: 'rt',
        expires_at: Date.now() + 3_600_000,
      })
    );
    return m;
  }

  const SUMMARY = {
    source: 'outlook:graph-user-1',
    applied: 2,
    conflicts: 0,
    skipped: 0,
    failed: 0,
    aborted: null,
    conflictOutcomes: [],
    failures: [],
    quarantinedNew: 0,
    quarantinedSkipped: 0,
    newToken: '{"v":1}',
  };

  it('runs the host engine over outlook:<user_id> with an Outlook connector built from the cursor', async () => {
    const runSync = vi.fn(
      async (request: {
        source: string;
        makeConnector: (cursor: string | null) => { source: string };
      }) => {
        expect(request.makeConnector(null).source).toBe(request.source);
        return SUMMARY;
      }
    );
    const lastCompletedAt = vi.fn(() => '2026-10-09T08:00:00.000Z');
    const getHealth = vi.fn(() => ({
      last_completed_at: '2026-10-09T08:00:00.000Z',
      cursor: null,
      open_conflicts: 1,
      quarantined: 0,
      photos_pending: 4,
    }));
    const m = connectedContext(
      {
        runSync,
        lastCompletedAt,
        liveRecordCount: vi.fn(() => 0),
        listPhotoPending: vi.fn(() => []),
        setPhoto: vi.fn(() => false),
        notifyPhotosStored: vi.fn(),
        getHealth,
      } as never,
      {
        // The last resync the runner recorded for this account (Story 54.3).
        lastResyncSource: 'outlook:graph-user-1',
        lastResyncReason: 'token-expired',
        lastResyncAt: '2026-10-14T07:00:00.000Z',
      }
    );
    await new OutlookPlugin().onLoad(m.ctx);

    const result = await invokeChannel(m, 'outlook:sync');

    expect(runSync).toHaveBeenCalledTimes(1);
    expect(runSync.mock.calls[0][0].source).toBe('outlook:graph-user-1');
    expect(result).toEqual({
      success: true,
      data: {
        status: 'completed',
        applied: 2,
        conflicts: 0,
        skipped: 0,
        failed: 0,
        aborted: false,
        quarantined_new: 0,
      },
    });
    expect((await invokeChannel(m, 'outlook:getSyncStatus')).data).toEqual({
      last_completed_at: '2026-10-09T08:00:00.000Z',
      in_progress: false,
    });
    expect(lastCompletedAt).toHaveBeenCalledWith('outlook:graph-user-1');
    // Story 54.3 — the health readout reaches the host through the plugin.
    expect((await invokeChannel(m, 'outlook:getSyncHealth')).data).toEqual({
      last_completed_at: '2026-10-09T08:00:00.000Z',
      has_cursor: false,
      folders_with_delta_link: 0,
      open_conflicts: 1,
      quarantined: 0,
      photos_pending: 4,
      // Read through `ctx.settings`, handed to the runner by `onLoad`.
      last_resync_at: '2026-10-14T07:00:00.000Z',
      last_resync_reason: 'token-expired',
    });
    expect(getHealth).toHaveBeenCalledWith('outlook:graph-user-1');
  });

  it('reports sync unavailable without a host contactSync', async () => {
    const m = connectedContext(null);
    await new OutlookPlugin().onLoad(m.ctx);

    expect((await invokeChannel(m, 'outlook:sync')).data).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
  });

  it('a withdrawn consent skips with reason consent and never runs the engine', async () => {
    const runSync = vi.fn();
    const m = connectedContext({ runSync, lastCompletedAt: vi.fn() } as never);
    m.consentService.getConsent.mockResolvedValue({
      success: true,
      data: { granted: false, revoked_at: '2026-10-01T00:00:00.000Z' },
    });
    await new OutlookPlugin().onLoad(m.ctx);

    expect((await invokeChannel(m, 'outlook:sync')).data).toEqual({
      status: 'skipped',
      reason: 'consent',
    });
    expect(runSync).not.toHaveBeenCalled();
  });
});

describe('OutlookPlugin — automatic sync triggers (Story 54.5)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Progress events the plugin sent to the renderer. */
  function progressEvents(m: MockContext): unknown[] {
    return m.electron.sendToRenderer.mock.calls
      .filter(([channel]) => channel === OUTLOOK_SYNC_PROGRESS_EVENT)
      .map(([, data]) => data);
  }

  it('subscribes to window focus once and arms the interval on load', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);

    expect(m.electron.onWindowFocus).toHaveBeenCalledTimes(1);
    expect(m.focusListeners.size).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    await plugin.onUnload();
  });

  it('a tick goes through the runner: a not-connected account is a silent skip', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);

    await vi.advanceTimersByTimeAsync(OUTLOOK_AUTO_SYNC_INTERVAL_MS * 1.1);

    expect(m.ctx.settings.get).toHaveBeenCalledWith('autoSync');
    expect(progressEvents(m)).toEqual([
      { phase: 'started', trigger: 'interval' },
      {
        phase: 'finished',
        trigger: 'interval',
        status: 'skipped',
        reason: 'not_connected',
      },
    ]);
    await plugin.onUnload();
  });

  it("runs nothing while the autoSync setting is 'false'", async () => {
    const m = createMockElectronContext({
      pluginSettings: { autoSync: 'false' },
    });
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);

    await vi.advanceTimersByTimeAsync(OUTLOOK_AUTO_SYNC_INTERVAL_MS * 3);
    for (const listener of m.focusListeners) listener();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(progressEvents(m)).toEqual([]);
    await plugin.onUnload();
  });

  it('leaves no timer or focus listener after unload', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    for (const listener of m.focusListeners) listener(); // debounce pending

    await plugin.onUnload();

    expect(m.focusListeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(OUTLOOK_AUTO_SYNC_INTERVAL_MS * 3);
    expect(progressEvents(m)).toEqual([]);
  });

  it('rolls back the armed timer when the focus subscription throws', async () => {
    const m = createMockElectronContext();
    m.electron.onWindowFocus.mockImplementationOnce(() => {
      throw new Error('no app');
    });
    const plugin = new OutlookPlugin();

    await expect(plugin.onLoad(m.ctx)).rejects.toThrow('no app');

    expect(vi.getTimerCount()).toBe(0);
    expect(m.registeredChannels.size).toBe(0);
  });
});

describe('OutlookPlugin rollback', () => {
  it('unregisters every channel and the connector, then rethrows', async () => {
    const m = createMockElectronContext();
    let calls = 0;
    m.ipcFactory.register.mockImplementation((config: { channel: string }) => {
      calls += 1;
      if (calls === 3) throw new Error('register failed');
      m.registeredChannels.add(config.channel);
    });
    const plugin = new OutlookPlugin();

    await expect(plugin.onLoad(m.ctx)).rejects.toThrow('register failed');

    expect(m.registeredChannels.size).toBe(0);
    expect(m.connectorRegistry.unregister).toHaveBeenCalledWith('outlook');
    expect(await plugin.healthCheck()).toEqual({
      ok: false,
      message: 'Outlook services not initialized',
    });
  });

  it('rolls back when the connector registration throws', async () => {
    const m = createMockElectronContext();
    m.connectorRegistry.register.mockImplementationOnce(() => {
      throw new Error('registry down');
    });
    const plugin = new OutlookPlugin();

    await expect(plugin.onLoad(m.ctx)).rejects.toThrow('registry down');

    expect(m.ipcFactory.register).not.toHaveBeenCalled();
    expect(m.connectorRegistry.unregister).not.toHaveBeenCalled();
    expect((await plugin.healthCheck()).ok).toBe(false);
  });

  it('still nulls refs when cleanup itself throws', async () => {
    const m = createMockElectronContext();
    let calls = 0;
    m.ipcFactory.register.mockImplementation(() => {
      calls += 1;
      if (calls === 2) throw new Error('register failed');
    });
    m.ipcFactory.unregister.mockImplementation(() => {
      throw new Error('unregister failed');
    });
    const plugin = new OutlookPlugin();
    await expect(plugin.onLoad(m.ctx)).rejects.toThrow();
    expect((await plugin.healthCheck()).ok).toBe(false);
  });
});

describe('OutlookPlugin.onUnload', () => {
  it('unregisters channels + connector and stops forwarding completions', async () => {
    routeFetch();
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    const data = await startViaChannel(m);
    const pending = m.callbacks.get(data.state)!;

    await plugin.onUnload();

    expect(m.registeredChannels.size).toBe(0);
    expect(m.connectorRegistry.unregister).toHaveBeenCalledWith('outlook');
    expect(m.callbacks.size).toBe(0);
    await pending({ code: 'c', state: data.state }).catch(() => undefined);
    expect(m.electron.sendToRenderer).not.toHaveBeenCalled();
    expect((await plugin.healthCheck()).ok).toBe(false);
  });

  it('stops the loopback server an in-flight attempt started', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    await startViaChannel(m);

    await plugin.onUnload();

    expect(m.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
  });

  it('does not touch the loopback server with no attempt in flight', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    await plugin.onUnload();
    expect(m.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('still resets its refs when cleanup throws', async () => {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    m.ipcFactory.unregister.mockImplementation(() => {
      throw new Error('unregister failed');
    });

    await expect(plugin.onUnload()).rejects.toThrow('unregister failed');

    expect(await plugin.healthCheck()).toEqual({
      ok: false,
      message: 'Outlook services not initialized',
    });
  });

  it('is safe before any load', async () => {
    await expect(new OutlookPlugin().onUnload()).resolves.toBeUndefined();
  });
});

describe('OutlookPlugin.healthCheck', () => {
  async function loaded() {
    const m = createMockElectronContext();
    const plugin = new OutlookPlugin();
    await plugin.onLoad(m.ctx);
    return { m, plugin };
  }

  it('reports not connected when there is no integration', async () => {
    const { plugin } = await loaded();
    expect(await plugin.healthCheck()).toEqual({
      ok: true,
      message: 'Outlook not connected (not an error)',
    });
  });

  it('reports connected when the entity and keychain blob agree', async () => {
    const { m, plugin } = await loaded();
    m.entities.set('int-1', {
      id: 'int-1',
      properties: { provider: 'outlook', status: 'connected' },
    });
    m.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({ access_token: 'a', refresh_token: 'r' })
    );
    expect(await plugin.healthCheck()).toEqual({
      ok: true,
      message: 'Outlook connected',
    });
  });

  it('reconciles a connected entity whose keychain blob is gone', async () => {
    const { m, plugin } = await loaded();
    m.entities.set('int-1', {
      id: 'int-1',
      properties: { provider: 'outlook', status: 'connected' },
    });

    expect(await plugin.healthCheck()).toEqual({
      ok: true,
      message: 'Outlook reconnect required',
    });
    expect(m.entities.get('int-1')!.properties).toMatchObject({
      status: 'disconnected',
    });
    expect(typeof m.entities.get('int-1')!.properties.disconnected_at).toBe(
      'string'
    );
  });

  it('reports a failing KG lookup as not ok', async () => {
    const { m, plugin } = await loaded();
    m.entityService.queryEntities.mockRejectedValueOnce(new Error('db down'));
    expect(await plugin.healthCheck()).toEqual({
      ok: false,
      message: 'db down',
    });
  });
});
