// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 62.3 AC2-AC5, AC7, AC8 — GmailService under the consent gate.
 *
 * These tests drive the REAL gate (`createGmailConsentGate`) over `vi.fn()`
 * readers rather than a hand-rolled gate double, so the wiring between service,
 * gate and interlock is exercised end to end in the main process.
 *
 * Every failure assertion pins the `code`. A test that only checked
 * `success === false` could not tell `CONSENT_REQUIRED` from
 * `CONSENT_UNAVAILABLE` from an ordinary keychain miss.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailService } from '../../../../../src/plugins/gmail/services/GmailService';
import { createGmailConsentGate } from '../../../../../src/plugins/gmail/services/gmailConsentGate';
import { GmailConnector } from '../../../../../src/plugins/gmail/GmailConnector';
import type { EntityService } from '../../../../../src/services/kg/EntityService.types';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../../../src/plugins/core/types';
import { OAuthRedirectHandler } from '../../../../../src/electron/oauth/OAuthRedirectHandler';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../../src/services/kg/privacy/consentInterlock';

vi.mock('electron', () => ({
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn((str: string) => Buffer.from(str)),
    decryptString: vi.fn((buf: Buffer) => buf.toString()),
  },
}));

vi.mock('../../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: {
    getInstance: vi.fn().mockReturnValue({
      startLoopbackServer: vi.fn(),
      registerCallback: vi.fn(),
      unregisterCallback: vi.fn(),
      stopLoopbackServer: vi.fn(),
    }),
  },
}));

const GRANTED = { granted: true, revoked_at: null };
const REVOKED = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };
/** What `getConsent` synthesises when no Consent entity exists. */
const ABSENT = { granted: false, granted_at: null, revoked_at: null };

const INTEGRATION_ID = 'integration-62-3';

function buildService(readers: {
  getConsent: ReturnType<typeof vi.fn>;
  getSetting: ReturnType<typeof vi.fn>;
}) {
  const mockEntityService = {
    getEntity: vi.fn().mockResolvedValue({ success: false }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities: [] } }),
  } as unknown as EntityService;

  const mockSettingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
    deleteSetting: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as SettingsService;

  const mockSecureStorage = {
    getPassword: vi.fn().mockResolvedValue(null),
    setPassword: vi.fn().mockResolvedValue(undefined),
    deletePassword: vi.fn().mockResolvedValue(true),
  } as unknown as SecureStorage;

  const gate = createGmailConsentGate({
    consentService: { getConsent: readers.getConsent } as any,
    settingsService: { getSetting: readers.getSetting },
  });

  const service = new GmailService(
    mockEntityService,
    mockSettingsService,
    mockSecureStorage,
    gate
  );

  // The delegate the gate must short-circuit. Replacing it is what lets these
  // tests assert "never called" rather than merely "the result failed".
  const oauthDelegate = vi
    .fn()
    .mockResolvedValue({ success: true, data: 'live-access-token' });
  (service as any).oauth.getValidAccessToken = oauthDelegate;
  const oauthRefresh = vi.fn().mockResolvedValue({
    success: true,
    data: {
      access_token: 'refreshed-access-token',
      expires_at: Date.now() + 3600_000,
    },
  });
  (service as any).oauth.refreshTokens = oauthRefresh;

  return {
    service,
    oauthDelegate,
    oauthRefresh,
    mockEntityService,
    mockSettingsService,
    mockSecureStorage,
  };
}

const sealed = () => vi.fn().mockResolvedValue({ success: true, data: true });
const unsealed = () => vi.fn().mockResolvedValue({ success: true, data: null });
const consentIs = (data: unknown) =>
  vi.fn().mockResolvedValue({ success: true, data });

describe('GmailService.getValidAccessToken — consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('AC2: sealed + no consent refuses BEFORE the OAuth delegate is touched', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: sealed(),
    });

    const result = await service.getValidAccessToken(INTEGRATION_ID);

    expect(result.success).toBe(false);
    expect(result.code).toBe('CONSENT_REQUIRED');
    // Neither the keychain read nor the refresh POST inside
    // GmailOAuthService.getValidAccessToken may run.
    expect(oauthDelegate).not.toHaveBeenCalled();
  });

  it('AC3: seal absent + no consent returns the token unchanged', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: unsealed(),
    });

    const result = await service.getValidAccessToken(INTEGRATION_ID);

    expect(result).toEqual({ success: true, data: 'live-access-token' });
    expect(oauthDelegate).toHaveBeenCalledWith(INTEGRATION_ID);
  });

  it('AC4: an explicit revocation refuses on both seal branches', async () => {
    for (const getSetting of [sealed(), unsealed()]) {
      const { service, oauthDelegate } = buildService({
        getConsent: consentIs(REVOKED),
        getSetting,
      });

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.code).toBe('CONSENT_REQUIRED');
      expect(oauthDelegate).not.toHaveBeenCalled();
    }
  });

  it('AC5: an unreadable consent store refuses with CONSENT_UNAVAILABLE', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: vi.fn().mockRejectedValue(new Error('store gone')),
      getSetting: sealed(),
    });

    const result = await service.getValidAccessToken(INTEGRATION_ID);

    expect(result.code).toBe('CONSENT_UNAVAILABLE');
    expect(oauthDelegate).not.toHaveBeenCalled();
  });

  it('a granted consent passes straight through to the delegate', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });

    await expect(service.getValidAccessToken(INTEGRATION_ID)).resolves.toEqual({
      success: true,
      data: 'live-access-token',
    });
    expect(oauthDelegate).toHaveBeenCalledTimes(1);
  });

  it('refuses construction when the gate is absent', () => {
    expect(
      () =>
        new GmailService(
          { queryEntities: vi.fn() } as unknown as EntityService,
          {
            getSetting: vi.fn(),
            setSetting: vi.fn(),
          } as unknown as SettingsService,
          {} as SecureStorage,
          undefined as never
        )
    ).toThrow('GmailConsentGate is required');
  });
});

describe('GmailService.refreshTokens — consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('refuses a sealed+revoked refresh BEFORE the OAuth delegate talks to Google', async () => {
    const { service, oauthRefresh } = buildService({
      getConsent: consentIs(REVOKED),
      getSetting: sealed(),
    });

    const result = await service.refreshTokens(INTEGRATION_ID);

    expect(result.success).toBe(false);
    expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    expect(oauthRefresh).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('refuses an unreadable consent store with CONSENT_UNAVAILABLE', async () => {
    const { service, oauthRefresh } = buildService({
      getConsent: vi.fn().mockRejectedValue(new Error('store gone')),
      getSetting: sealed(),
    });

    const result = await service.refreshTokens(INTEGRATION_ID);

    expect(result.success).toBe(false);
    expect(result.code).toBe(CONSENT_UNAVAILABLE_CODE);
    expect(oauthRefresh).not.toHaveBeenCalled();
  });

  it('refreshes when consent is granted', async () => {
    const { service, oauthRefresh } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });

    const result = await service.refreshTokens(INTEGRATION_ID);

    expect(result.success).toBe(true);
    expect(oauthRefresh).toHaveBeenCalledWith(INTEGRATION_ID);
  });
});

describe('GmailService.startOAuthFlow — consent gate', () => {
  it('refuses the generic connector path before OAuth starts', async () => {
    const { service } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: sealed(),
    });
    const oauthStart = vi.fn();
    (service as any).oauth.startOAuthFlow = oauthStart;

    await expect(service.startOAuthFlow()).resolves.toMatchObject({
      success: false,
      code: CONSENT_REQUIRED_CODE,
    });
    expect(oauthStart).not.toHaveBeenCalled();
  });

  it('preserves CONSENT_UNAVAILABLE when the consent store cannot be read', async () => {
    const { service } = buildService({
      getConsent: vi.fn().mockResolvedValue({
        success: false,
        error: 'Consent store unavailable',
      }),
      getSetting: sealed(),
    });
    const oauthStart = vi.fn();
    (service as any).oauth.startOAuthFlow = oauthStart;

    await expect(service.startOAuthFlow()).resolves.toMatchObject({
      success: false,
      code: CONSENT_UNAVAILABLE_CODE,
    });
    expect(oauthStart).not.toHaveBeenCalled();
  });

  it('starts OAuth when consent is granted', async () => {
    const { service } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });
    const oauthStart = vi.fn().mockResolvedValue({
      success: true,
      data: {
        auth_url: 'https://accounts.google.test',
        state: 'state-1',
        integration_id: INTEGRATION_ID,
      },
    });
    (service as any).oauth.startOAuthFlow = oauthStart;

    await expect(service.startOAuthFlow()).resolves.toMatchObject({
      success: true,
    });
    expect(oauthStart).toHaveBeenCalledTimes(1);
  });
});

describe('GmailService — AC8: neither input is cached', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('a revocation between two calls on ONE instance binds on the second', async () => {
    const getConsent = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: GRANTED })
      .mockResolvedValueOnce({ success: true, data: REVOKED });
    const { service, oauthDelegate } = buildService({
      getConsent,
      getSetting: sealed(),
    });

    expect((await service.getValidAccessToken(INTEGRATION_ID)).success).toBe(
      true
    );
    const second = await service.getValidAccessToken(INTEGRATION_ID);

    expect(second.code).toBe('CONSENT_REQUIRED');
    expect(oauthDelegate).toHaveBeenCalledTimes(1);
  });

  it('the SEAL flipping absent → present between two calls binds on the second', async () => {
    // The case that kills a construction-time seal cache: an implementation
    // re-reading consent but caching the seal would leave a session that
    // started before the fire-and-forget backfill ungated for its whole life.
    const getSetting = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: true, data: null })
      .mockResolvedValueOnce({ success: true, data: true });
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting,
    });

    expect((await service.getValidAccessToken(INTEGRATION_ID)).success).toBe(
      true
    );
    const second = await service.getValidAccessToken(INTEGRATION_ID);

    expect(second.code).toBe('CONSENT_REQUIRED');
    expect(oauthDelegate).toHaveBeenCalledTimes(1);
    expect(getSetting).toHaveBeenCalledTimes(3);
  });
});

describe('AC7 — the in-class bypasses are closed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('getMessages refuses without reaching the Gmail API', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: sealed(),
    });

    const result = await service.getMessages(INTEGRATION_ID);

    // Story 62.6 preserves the refusal code through the method's catch/result
    // conversion while still proving that no request left the process.
    expect(result.success).toBe(false);
    expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    expect(oauthDelegate).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('getContacts refuses without reaching the People API', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: sealed(),
    });

    const result = await service.getContacts(INTEGRATION_ID);

    expect(result.success).toBe(false);
    expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    expect(oauthDelegate).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('GmailConnector.fetchData — the connector:sync path — makes no fetch', async () => {
    // connector:sync -> GmailConnector.fetchData -> getMessages was an ungated
    // route to the Gmail API reachable from a registered IPC channel.
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(ABSENT),
      getSetting: sealed(),
    });
    const connector = new GmailConnector(service);

    const result = await connector.fetchData({
      integrationId: INTEGRATION_ID,
    } as any);

    expect(result.success).toBe(false);
    expect(oauthDelegate).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('GmailConnector.fetchData still reaches the API when consent is granted', async () => {
    const { service, oauthDelegate } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: 'msg-1' }] }),
    });
    const connector = new GmailConnector(service);

    const result = await connector.fetchData({
      integrationId: INTEGRATION_ID,
    } as any);

    expect(result.success).toBe(true);
    expect(oauthDelegate).toHaveBeenCalledWith(INTEGRATION_ID);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('GmailService.handleCallback — consent gate (DW-158)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it.each([
    ['revoked', consentIs(REVOKED), CONSENT_REQUIRED_CODE],
    [
      'unreadable',
      vi.fn().mockRejectedValue(new Error('store gone')),
      CONSENT_UNAVAILABLE_CODE,
    ],
  ])(
    'consent %s → refuses before state lookup, token exchange, or keychain write',
    async (_label, getConsent, expectedCode) => {
      const {
        service,
        mockEntityService,
        mockSettingsService,
        mockSecureStorage,
      } = buildService({ getConsent, getSetting: sealed() });

      const result = await service.handleCallback('auth-code', 'state-xyz');

      expect(result.success).toBe(false);
      expect(result.code).toBe(expectedCode);
      expect(global.fetch).not.toHaveBeenCalled();
      expect(mockSecureStorage.setPassword).not.toHaveBeenCalled();
      expect(mockSecureStorage.getPassword).not.toHaveBeenCalled();
      expect(mockSettingsService.getSetting).not.toHaveBeenCalled();
      expect(mockEntityService.getEntity).not.toHaveBeenCalled();
    }
  );

  it('granted consent proceeds to the existing flow (state lookup runs)', async () => {
    const { service, mockSettingsService } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });

    const result = await service.handleCallback('auth-code', 'state-xyz');

    // The mock state store has no entry, so the flow fails on its own terms —
    // past the gate, without a consent code.
    expect(mockSettingsService.getSetting).toHaveBeenCalled();
    expect(result.success).toBe(false);
    expect(result.code).toBeUndefined();
  });

  it('loopback callback: consent revoked after start refuses, emits a failure and no completion', async () => {
    // Granted at start, revoked by the time Google redirects to the loopback.
    const getConsent = vi
      .fn()
      .mockResolvedValueOnce({ success: true, data: GRANTED })
      .mockResolvedValue({ success: true, data: REVOKED });
    const {
      service,
      mockEntityService,
      mockSettingsService,
      mockSecureStorage,
    } = buildService({ getConsent, getSetting: sealed() });
    (
      mockEntityService.queryEntities as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      success: true,
      data: { entities: [{ id: INTEGRATION_ID, properties: {} }] },
    });
    const redirectHandler = OAuthRedirectHandler.getInstance() as unknown as {
      startLoopbackServer: ReturnType<typeof vi.fn>;
      registerCallback: ReturnType<typeof vi.fn>;
      unregisterCallback: ReturnType<typeof vi.fn>;
      stopLoopbackServer: ReturnType<typeof vi.fn>;
    };
    redirectHandler.startLoopbackServer.mockResolvedValue(
      'http://127.0.0.1:5555/callback'
    );
    const completed = vi.fn();
    const failed = vi.fn();
    service.onOAuthCompleted(completed);
    service.onOAuthFailed(failed);

    const start = await service.startOAuthFlow({
      client_id: 'client-id',
      client_secret: 'client-secret',
    });
    expect(start.success).toBe(true);
    const [registeredState, loopbackHandler] =
      redirectHandler.registerCallback.mock.calls[
        redirectHandler.registerCallback.mock.calls.length - 1
      ];

    vi.mocked(mockSecureStorage.setPassword).mockClear();
    vi.mocked(mockSecureStorage.getPassword).mockClear();
    vi.mocked(mockSettingsService.getSetting).mockClear();

    // DW-201: the handler rejects so the host serves "Authorization Failed".
    await expect(
      loopbackHandler({ code: 'auth-code', state: registeredState })
    ).rejects.toThrow();

    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockSecureStorage.setPassword).not.toHaveBeenCalled();
    expect(mockSecureStorage.getPassword).not.toHaveBeenCalled();
    expect(mockSettingsService.getSetting).not.toHaveBeenCalled();
    expect(mockEntityService.getEntity).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith({
      integration_id: INTEGRATION_ID,
      oauth_state: registeredState,
      error: expect.any(String),
      code: CONSENT_REQUIRED_CODE,
    });
    // Released: callback unregistered, server stopped, state record dropped,
    // and the first-time attempt settled as `error`.
    expect(redirectHandler.unregisterCallback).toHaveBeenCalledWith(
      registeredState
    );
    expect(redirectHandler.stopLoopbackServer).toHaveBeenCalled();
    expect(mockSettingsService.deleteSetting).toHaveBeenCalledWith(
      `oauth_state_${registeredState}`
    );
    expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
      INTEGRATION_ID,
      { status: 'error' }
    );
    expect(getConsent).toHaveBeenCalledTimes(2);
  });
});

describe('GmailService.checkConsent + GmailConnector health (DW-320)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it('checkConsent resolves null when consent is granted', async () => {
    const { service } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });

    await expect(service.checkConsent()).resolves.toBeNull();
  });

  it.each([
    ['withdrawn', consentIs(REVOKED), CONSENT_REQUIRED_CODE],
    [
      'unreadable',
      vi.fn().mockRejectedValue(new Error('store gone')),
      CONSENT_UNAVAILABLE_CODE,
    ],
  ])(
    'testConnection with %s consent reports the refusal and reads no credentials',
    async (_label, getConsent, code) => {
      const { service, mockSecureStorage } = buildService({
        getConsent,
        getSetting: sealed(),
      });
      const isAuthenticated = vi.fn().mockResolvedValue(true);
      (service as any).oauth.isAuthenticated = isAuthenticated;
      const connector = new GmailConnector(service);

      const result = await connector.testConnection(INTEGRATION_ID);

      expect(result.success).toBe(false);
      expect(result.code).toBe(code);
      expect(isAuthenticated).not.toHaveBeenCalled();
      expect(mockSecureStorage.getPassword).not.toHaveBeenCalled();
      await expect(service.checkConsent()).resolves.toMatchObject({ code });
    }
  );

  it('testConnection with granted consent keeps the healthy answer', async () => {
    const { service } = buildService({
      getConsent: consentIs(GRANTED),
      getSetting: sealed(),
    });
    (service as any).oauth.isAuthenticated = vi.fn().mockResolvedValue(true);
    const connector = new GmailConnector(service);

    const result = await connector.testConnection(INTEGRATION_ID);

    expect(result.success).toBe(true);
    expect(result.data?.healthy).toBe(true);
  });
});
