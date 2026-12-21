// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook IPC handlers — Story 54.1: start / status ladder / disconnect.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { registerOutlookHandlers } from '../../../../src/plugins/outlook/handlers/outlookHandlers';

type Handler = (params: unknown) => Promise<{
  success: boolean;
  data?: any;
  error?: string;
}>;

interface RegisteredConfig {
  channel: string;
  schema?: { safeParse: (v: unknown) => { success: boolean } };
  rateLimit?: { maxRequests: number; windowMs: number };
  handler: Handler;
}

function makeFactory() {
  const configs = new Map<string, RegisteredConfig>();
  return {
    configs,
    factory: {
      register: vi.fn((config: RegisteredConfig) => {
        configs.set(config.channel, config);
      }),
      unregister: vi.fn((channel: string) => {
        configs.delete(channel);
      }),
    },
  };
}

function makeService(
  integration: { id: string; properties?: Record<string, unknown> } | null
) {
  return {
    startOAuthFlow: vi.fn().mockResolvedValue({
      success: true,
      data: { auth_url: 'https://x', state: 's-1', integration_id: 'int-1' },
    }),
    setAppRegistration: vi.fn().mockResolvedValue({
      success: true,
      data: { client_id_source: 'user' },
    }),
    getAppRegistration: vi.fn().mockResolvedValue(null),
    isConfigured: vi.fn().mockResolvedValue(true),
    getIntegration: vi.fn().mockResolvedValue(integration),
    hasStoredCredentials: vi.fn().mockResolvedValue(true),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    reconcileMissingCredentials: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue({ success: true }),
  };
}

const CONNECTED = {
  id: 'int-1',
  properties: { status: 'connected', user_email: 'ada@contoso.com' },
};

function setup(service: ReturnType<typeof makeService> | null) {
  const { factory, configs } = makeFactory();
  const onAppRegistrationSaved = vi.fn();
  const channels = registerOutlookHandlers(factory as never, {
    outlookOAuthService: service,
    onAppRegistrationSaved,
  });
  const call = (channel: string, params: unknown = {}) =>
    configs.get(channel)!.handler(params);
  return { channels, configs, factory, call, onAppRegistrationSaved };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('registration', () => {
  it('registers exactly the eight outlook channels with schemas and rate limits', () => {
    const { channels, configs } = setup(makeService(null));
    expect(channels).toEqual([
      'outlook:getStatus',
      'outlook:startOAuth',
      'outlook:setAppRegistration',
      'outlook:getAppRegistration',
      'outlook:disconnect',
      'outlook:sync',
      'outlook:getSyncStatus',
      'outlook:getSyncHealth',
    ]);
    expect(channels).not.toContain('outlook:completeOAuth');
    for (const channel of channels) {
      const config = configs.get(channel)!;
      // Every channel takes an empty payload except the registration write.
      expect(config.schema?.safeParse({}).success).toBe(
        channel !== 'outlook:setAppRegistration'
      );
      expect(config.rateLimit?.windowMs).toBe(60000);
    }
    expect(
      configs.get('outlook:setAppRegistration')!.rateLimit?.maxRequests
    ).toBe(10);
    expect(configs.get('outlook:startOAuth')!.rateLimit?.maxRequests).toBe(5);
    expect(configs.get('outlook:getStatus')!.rateLimit?.maxRequests).toBe(60);
    expect(configs.get('outlook:sync')!.rateLimit?.maxRequests).toBe(10);
    expect(configs.get('outlook:getSyncStatus')!.rateLimit?.maxRequests).toBe(
      60
    );
    expect(configs.get('outlook:getSyncHealth')!.rateLimit?.maxRequests).toBe(
      60
    );
  });

  it('unregisters already-registered channels when a later registration throws', () => {
    const { factory } = makeFactory();
    let calls = 0;
    factory.register.mockImplementation(() => {
      calls += 1;
      if (calls === 2) throw new Error('duplicate');
    });
    expect(() =>
      registerOutlookHandlers(factory as never, {
        outlookOAuthService: makeService(null),
      })
    ).toThrow('duplicate');
    expect(factory.unregister).toHaveBeenCalledWith('outlook:getStatus');
    expect(factory.unregister).toHaveBeenCalledTimes(1);
  });
});

describe('outlook:getStatus ladder', () => {
  it('no service', async () => {
    const { call } = setup(null);
    expect(await call('outlook:getStatus')).toEqual({
      success: true,
      data: {
        configured: false,
        connected: false,
        authenticated: false,
        reason: 'Service not available',
      },
    });
  });

  it('no integration', async () => {
    const { call } = setup(makeService(null));
    expect((await call('outlook:getStatus')).data).toEqual({
      configured: true,
      connected: false,
      authenticated: false,
      reason: 'No integration configured',
    });
  });

  it('reports configured:false when MICROSOFT_CLIENT_ID is unset (every branch)', async () => {
    const none = makeService(null);
    none.isConfigured.mockResolvedValue(false);
    expect((await setup(none).call('outlook:getStatus')).data).toMatchObject({
      configured: false,
      connected: false,
    });

    const stale = makeService(CONNECTED);
    stale.isConfigured.mockResolvedValue(false);
    expect((await setup(stale).call('outlook:getStatus')).data).toMatchObject({
      configured: false,
      connected: true,
    });
  });

  it.each([
    ['pending', 'OAuth pending'],
    ['error', 'OAuth error'],
    ['disconnected', 'OAuth disconnected'],
    [undefined, 'OAuth pending'],
  ])('entity status %s → not connected (%s)', async (status, reason) => {
    const service = makeService({ id: 'int-1', properties: { status } });
    const { call } = setup(service);
    expect((await call('outlook:getStatus')).data).toEqual({
      configured: true,
      connected: false,
      authenticated: false,
      reason,
      integration_id: 'int-1',
    });
    expect(service.hasStoredCredentials).not.toHaveBeenCalled();
  });

  it('connected entity with the keychain blob gone → Reconnect required + reconcile', async () => {
    const service = makeService(CONNECTED);
    service.hasStoredCredentials.mockResolvedValue(false);
    const { call } = setup(service);
    expect((await call('outlook:getStatus')).data).toEqual({
      configured: true,
      connected: false,
      authenticated: false,
      reason: 'Reconnect required',
      integration_id: 'int-1',
      email: 'ada@contoso.com',
    });
    expect(service.reconcileMissingCredentials).toHaveBeenCalledWith('int-1');
  });

  it('rejects (never a false "No integration configured") when the integration lookup fails', async () => {
    // The real factory turns the rejection into `{success:false, code:'INTERNAL_ERROR'}`.
    const service = makeService(CONNECTED);
    service.getIntegration.mockRejectedValueOnce(new Error('SQLITE_BUSY'));
    const { call } = setup(service);
    await expect(call('outlook:getStatus')).rejects.toThrow('SQLITE_BUSY');
    expect(service.hasStoredCredentials).not.toHaveBeenCalled();
    expect(service.reconcileMissingCredentials).not.toHaveBeenCalled();
  });

  it('connected → email, authenticated and integration_id', async () => {
    const service = makeService(CONNECTED);
    service.isAuthenticated.mockResolvedValue(false);
    const { call } = setup(service);
    expect((await call('outlook:getStatus')).data).toEqual({
      configured: true,
      connected: true,
      authenticated: false,
      integration_id: 'int-1',
      email: 'ada@contoso.com',
    });
    expect(service.reconcileMissingCredentials).not.toHaveBeenCalled();
  });
});

describe('outlook:startOAuth', () => {
  it('delegates to the service', async () => {
    const service = makeService(null);
    const { call } = setup(service);
    expect(await call('outlook:startOAuth')).toEqual({
      success: true,
      data: { auth_url: 'https://x', state: 's-1', integration_id: 'int-1' },
    });
  });

  it.each(['CONSENT_REQUIRED', 'CONSENT_UNAVAILABLE'])(
    'returns a %s refusal with its code unchanged',
    async (code) => {
      const service = makeService(null);
      service.startOAuthFlow.mockResolvedValueOnce({
        success: false,
        code,
        error: 'refused',
      });
      const { call } = setup(service);
      expect(await call('outlook:startOAuth')).toEqual({
        success: false,
        code,
        error: 'refused',
      });
    }
  );

  it('fails without a service', async () => {
    const { call } = setup(null);
    expect(await call('outlook:startOAuth')).toEqual({
      success: false,
      error: 'Outlook service not available',
    });
  });
});

describe('outlook:setAppRegistration', () => {
  const PAYLOAD = {
    client_id: '11111111-2222-3333-4444-555555555555',
    tenant: 'common',
  };

  it('validates the payload shape', () => {
    const { configs } = setup(makeService(null));
    const schema = configs.get('outlook:setAppRegistration')!.schema!;
    expect(schema.safeParse(PAYLOAD).success).toBe(true);
    expect(
      schema.safeParse({ client_id: '11111111-2222-3333-4444-555555555555' })
        .success
    ).toBe(true);
    expect(schema.safeParse({ client_id: '   ' }).success).toBe(false);
    expect(schema.safeParse({ client_id: 'x'.repeat(65) }).success).toBe(false);
    expect(schema.safeParse({ tenant: 'common' }).success).toBe(false);
  });

  it('saves through the service and tells the plugin', async () => {
    const service = makeService(null);
    const { call, onAppRegistrationSaved } = setup(service);

    expect(await call('outlook:setAppRegistration', PAYLOAD)).toEqual({
      success: true,
      data: { client_id_source: 'user' },
    });
    expect(service.setAppRegistration).toHaveBeenCalledWith(PAYLOAD);
    expect(onAppRegistrationSaved).toHaveBeenCalledTimes(1);
  });

  it('returns a refusal unchanged and does not notify the plugin', async () => {
    const service = makeService(null);
    service.setAppRegistration.mockResolvedValueOnce({
      success: false,
      error: 'bad id',
    });
    const { call, onAppRegistrationSaved } = setup(service);

    expect(await call('outlook:setAppRegistration', PAYLOAD)).toEqual({
      success: false,
      error: 'bad id',
    });
    expect(onAppRegistrationSaved).not.toHaveBeenCalled();
  });

  it('fails without a service', async () => {
    const { call } = setup(null);
    expect(await call('outlook:setAppRegistration', PAYLOAD)).toEqual({
      success: false,
      error: 'Outlook service not available',
    });
  });
});

describe('outlook:getAppRegistration', () => {
  it('returns what the user entered, marked as theirs', async () => {
    const service = makeService(null);
    service.getAppRegistration.mockResolvedValueOnce({
      client_id: '11111111-2222-3333-4444-555555555555',
      tenant: 'organizations',
    });
    const { call, configs } = setup(service);

    expect(await call('outlook:getAppRegistration')).toEqual({
      success: true,
      data: {
        client_id_source: 'user',
        client_id: '11111111-2222-3333-4444-555555555555',
        tenant: 'organizations',
      },
    });
    expect(
      configs.get('outlook:getAppRegistration')!.rateLimit?.maxRequests
    ).toBe(60);
  });

  it('reports a build-time id by its source only, never its value', async () => {
    const { call } = setup(makeService(null));
    expect(await call('outlook:getAppRegistration')).toEqual({
      success: true,
      data: { client_id_source: 'build' },
    });
  });

  it('reports no source when no id is known', async () => {
    const service = makeService(null);
    service.isConfigured.mockResolvedValueOnce(false);
    const { call } = setup(service);
    expect(await call('outlook:getAppRegistration')).toEqual({
      success: true,
      data: { client_id_source: null },
    });
  });

  it('fails without a service', async () => {
    const { call } = setup(null);
    expect(await call('outlook:getAppRegistration')).toEqual({
      success: false,
      error: 'Outlook service not available',
    });
  });
});

describe('outlook:disconnect', () => {
  it('disconnects the integration', async () => {
    const service = makeService(CONNECTED);
    const { call } = setup(service);
    expect(await call('outlook:disconnect')).toEqual({
      success: true,
      data: { disconnected: true, integration_id: 'int-1' },
    });
    expect(service.disconnect).toHaveBeenCalledWith('int-1');
  });

  it('is a no-op success when nothing is configured', async () => {
    const service = makeService(null);
    const { call } = setup(service);
    expect(await call('outlook:disconnect')).toEqual({
      success: true,
      data: { disconnected: false, reason: 'No integration configured' },
    });
    expect(service.disconnect).not.toHaveBeenCalled();
  });

  it('fails (never a false "disconnected") when the integration lookup fails', async () => {
    const service = makeService(CONNECTED);
    service.getIntegration.mockRejectedValueOnce(new Error('SQLITE_BUSY'));
    const { call } = setup(service);
    expect(await call('outlook:disconnect')).toEqual({
      success: false,
      error: 'SQLITE_BUSY',
    });
    expect(service.disconnect).not.toHaveBeenCalled();
  });

  it('surfaces a failed disconnect and a missing service', async () => {
    const service = makeService(CONNECTED);
    service.disconnect.mockResolvedValueOnce({ success: false });
    const { call } = setup(service);
    expect(await call('outlook:disconnect')).toEqual({
      success: false,
      error: 'Failed to disconnect Outlook',
    });
    const noService = setup(null);
    expect(await noService.call('outlook:disconnect')).toEqual({
      success: false,
      error: 'Outlook service not available',
    });
  });
});

describe('outlook:sync / outlook:getSyncStatus (Story 54.2)', () => {
  function setupSync(
    runner: {
      runNow: ReturnType<typeof vi.fn>;
      getStatus: ReturnType<typeof vi.fn>;
      getHealth?: ReturnType<typeof vi.fn>;
    } | null
  ) {
    const { factory, configs } = makeFactory();
    registerOutlookHandlers(factory as never, {
      outlookOAuthService: makeService(CONNECTED),
      outlookSyncRunner: runner as never,
    });
    return (channel: string) => configs.get(channel)!.handler({});
  }

  it('delegates "Sync now" to the runner and returns its result unchanged', async () => {
    const data = { status: 'skipped', reason: 'consent' };
    const runner = {
      runNow: vi.fn().mockResolvedValue({ success: true, data }),
      getStatus: vi.fn(),
    };
    const call = setupSync(runner);
    expect(await call('outlook:sync')).toEqual({ success: true, data });
    expect(runner.runNow).toHaveBeenCalledTimes(1);
  });

  it('delegates the status read to the runner', async () => {
    const data = {
      last_completed_at: '2026-10-09T08:00:00.000Z',
      in_progress: true,
    };
    const runner = {
      runNow: vi.fn(),
      getStatus: vi.fn().mockResolvedValue({ success: true, data }),
    };
    const call = setupSync(runner);
    expect(await call('outlook:getSyncStatus')).toEqual({
      success: true,
      data,
    });
  });

  it('delegates the sync-health read to the runner (Story 54.3)', async () => {
    const data = {
      last_completed_at: null,
      has_cursor: true,
      folders_with_delta_link: 2,
      open_conflicts: 0,
      quarantined: 1,
      photos_pending: 3,
      last_resync_at: '2026-10-14T08:00:00.000Z',
      last_resync_reason: 'token-expired',
    };
    const runner = {
      runNow: vi.fn(),
      getStatus: vi.fn(),
      getHealth: vi.fn().mockResolvedValue({ success: true, data }),
    };
    const call = setupSync(runner);
    expect(await call('outlook:getSyncHealth')).toEqual({
      success: true,
      data,
    });
    expect(runner.runNow).not.toHaveBeenCalled();
  });

  it('fails every sync channel cleanly without a runner', async () => {
    const call = setupSync(null);
    for (const channel of [
      'outlook:sync',
      'outlook:getSyncStatus',
      'outlook:getSyncHealth',
    ]) {
      expect(await call(channel)).toEqual({
        success: false,
        error: 'Outlook contact sync not available',
      });
    }
  });
});
