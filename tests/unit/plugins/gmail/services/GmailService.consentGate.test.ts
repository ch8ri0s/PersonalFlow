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
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities: [] } }),
  } as unknown as EntityService;

  const mockSettingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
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

  return { service, oauthDelegate };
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

  it('keeps pre-62.3 behaviour when no gate is injected (test-site construction)', async () => {
    // The fourth argument is optional purely so the three pre-62.3 test sites
    // keep compiling. Production wiring always supplies a gate.
    const ungated = new GmailService(
      { queryEntities: vi.fn() } as unknown as EntityService,
      {
        getSetting: vi.fn(),
        setSetting: vi.fn(),
      } as unknown as SettingsService,
      {} as SecureStorage
    );
    const oauthDelegate = vi
      .fn()
      .mockResolvedValue({ success: true, data: 'live-access-token' });
    (ungated as any).oauth.getValidAccessToken = oauthDelegate;

    await expect(ungated.getValidAccessToken(INTEGRATION_ID)).resolves.toEqual({
      success: true,
      data: 'live-access-token',
    });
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
    expect(getSetting).toHaveBeenCalledTimes(2);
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

    // The code is discarded here by the pre-existing `throw new Error(...)` —
    // re-plumbing that is FR36 / Story 62.6. What matters now is that the
    // refusal happened and no request left the process.
    expect(result.success).toBe(false);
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
