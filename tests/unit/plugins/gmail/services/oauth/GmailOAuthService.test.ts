/**
 * GmailOAuthService — focused unit tests on the stateful sub-service.
 *
 * Phase B added a `GmailOAuthService` class that owns the OAuth lifecycle
 * (refresh-promise dedup, expiry math, keychain I/O). These tests exercise
 * invariants that were previously locked behind `GmailService`'s public
 * surface — most notably the single-flight refresh promise, which used to
 * require sequencing two `gmailService.refreshTokens()` calls through the
 * facade and inferring sharing from network-fetch counts. Going through
 * the sub-service directly lets each test target one invariant.
 *
 * Out of scope here (covered by GmailService.oauth.test.ts and
 * GmailService.token-lifecycle.test.ts):
 *   - Full OAuth start flow / callback handling
 *   - PKCE code-verifier <-> code-challenge plumbing
 *   - keychain serialization round-trips
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailOAuthService } from '../../../../../../src/plugins/gmail/services/oauth/GmailOAuthService';
import type { OAuthTokens } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';
import type { EntityService } from '../../../../../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../../../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../../../../src/plugins/core/types';
import { withGoogleClientIdEnv } from '../../../../../helpers/withGoogleClientIdEnv';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../../../src/shared/oauthLoopback';
import {
  GMAIL_OAUTH_TIMEOUT_CODE,
  GMAIL_OAUTH_TIMEOUT_ERROR,
} from '../../../../../../src/shared/ipcChannelAllowlist';
import type { GmailConsentGate } from '../../../../../../src/plugins/gmail/services/gmailConsentGate';
import { CONSENT_REQUIRED_CODE } from '../../../../../../src/services/kg/privacy/consentInterlock';
import { shell } from 'electron';

vi.mock('electron', () => ({
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn((s: string) => Buffer.from(s)),
    decryptString: vi.fn((b: Buffer) => b.toString()),
  },
}));

vi.mock('../../../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: {
    getInstance: vi.fn().mockReturnValue({
      startLoopbackServer: vi.fn(),
      registerCallback: vi.fn(),
      unregisterCallback: vi.fn(),
      stopLoopbackServer: vi.fn(),
    }),
  },
}));

global.fetch = vi.fn();

const INTEGRATION_ID = 'integration-phase-b';
const KEYCHAIN_SERVICE = 'personalflow-gmail-oauth';

function makeTokens(overrides: Partial<OAuthTokens> = {}): OAuthTokens {
  return {
    access_token: 'ya29.access',
    refresh_token: '1//refresh',
    token_type: 'Bearer',
    expires_in: 3600,
    expires_at: new Date(Date.now() + 3600 * 1000),
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
    ...overrides,
  };
}

interface Harness {
  service: GmailOAuthService;
  entityService: EntityService;
  settingsService: SettingsService;
  secureStorage: SecureStorage;
}

function buildHarness(): Harness {
  const entityService = {
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: INTEGRATION_ID, properties: {} },
    }),
    getEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: INTEGRATION_ID,
        properties: {
          provider: 'gmail',
          status: 'connected',
          client_id: 'test-client-id',
          redirect_uri: 'http://127.0.0.1:54321/callback',
        },
      },
    }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities: [] } }),
    deleteEntity: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as EntityService;

  const settingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
    deleteSetting: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as SettingsService;

  const secureStorage: SecureStorage = {
    setPassword: vi.fn().mockResolvedValue(undefined),
    getPassword: vi.fn().mockResolvedValue(null),
    deletePassword: vi.fn().mockResolvedValue(true),
  };

  return {
    service: new GmailOAuthService(
      entityService,
      settingsService,
      secureStorage,
      async () => null
    ),
    entityService,
    settingsService,
    secureStorage,
  };
}

/** Stub the keychain to return given tokens for the test integration. */
function primeKeychainTokens(
  secureStorage: SecureStorage,
  tokens: OAuthTokens
): void {
  (secureStorage.getPassword as ReturnType<typeof vi.fn>).mockImplementation(
    async (service: string, account: string) => {
      if (service === KEYCHAIN_SERVICE && account === INTEGRATION_ID) {
        return JSON.stringify(tokens);
      }
      return null;
    }
  );
}

/**
 * Map-backed SecureStorage so OAuthTokenStore generation bumps from
 * store/delete are observable across a suspended refresh (mock getPassword
 * stubs alone do not clear the blob after deletePassword).
 */
function makeMapSecureStorage(): SecureStorage {
  const blobs = new Map<string, string>();
  const key = (service: string, account: string) => `${service}::${account}`;
  return {
    getPassword: vi.fn(
      async (service, account) => blobs.get(key(service, account)) ?? null
    ),
    setPassword: vi.fn(async (service, account, password) => {
      blobs.set(key(service, account), password);
    }),
    deletePassword: vi.fn(async (service, account) => {
      blobs.delete(key(service, account));
      return true;
    }),
  };
}

function buildHarnessWithMapStorage(): Harness {
  const entityService = {
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: INTEGRATION_ID, properties: {} },
    }),
    getEntity: vi.fn().mockResolvedValue({
      success: true,
      data: {
        id: INTEGRATION_ID,
        properties: {
          provider: 'gmail',
          status: 'connected',
          client_id: 'test-client-id',
          redirect_uri: 'http://127.0.0.1:54321/callback',
        },
      },
    }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    queryEntities: vi
      .fn()
      .mockResolvedValue({ success: true, data: { entities: [] } }),
    deleteEntity: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as EntityService;

  const settingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
    deleteSetting: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as SettingsService;

  const secureStorage = makeMapSecureStorage();
  return {
    service: new GmailOAuthService(
      entityService,
      settingsService,
      secureStorage,
      async () => null
    ),
    entityService,
    settingsService,
    secureStorage,
  };
}

describe('GmailOAuthService', () => {
  withGoogleClientIdEnv();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Constructor invariants
  // ──────────────────────────────────────────────────────────────────────
  describe('constructor', () => {
    it('throws when entityService is missing', () => {
      const settingsService = {} as SettingsService;
      const secureStorage = {} as SecureStorage;
      expect(
        () =>
          new GmailOAuthService(
            null as unknown as EntityService,
            settingsService,
            secureStorage,
            async () => null
          )
      ).toThrow(/EntityService is required/);
    });

    it('throws when settingsService is missing', () => {
      const entityService = {} as EntityService;
      const secureStorage = {} as SecureStorage;
      expect(
        () =>
          new GmailOAuthService(
            entityService,
            null as unknown as SettingsService,
            secureStorage,
            async () => null
          )
      ).toThrow(/SettingsService is required/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // isAuthenticated — 5-minute expiry buffer
  // ──────────────────────────────────────────────────────────────────────
  describe('isAuthenticated', () => {
    it('returns false when no tokens in keychain', async () => {
      const { service } = buildHarness();
      // Default getPassword returns null → no tokens
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(
        false
      );
    });

    it('returns true when expires_at is far in the future', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({ expires_at: new Date(Date.now() + 60 * 60 * 1000) })
      );
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(true);
    });

    it('returns false when expires_at is within the 5-minute buffer', async () => {
      const { service, secureStorage } = buildHarness();
      // 4 minutes in the future — inside the 5-minute buffer
      primeKeychainTokens(
        secureStorage,
        makeTokens({ expires_at: new Date(Date.now() + 4 * 60 * 1000) })
      );
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(
        false
      );
    });

    it('returns false when expires_at is already past', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({ expires_at: new Date(Date.now() - 60 * 1000) })
      );
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(
        false
      );
    });

    it('returns true when no expires_at field is present (assume valid)', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({ expires_at: undefined, expires_in: undefined })
      );
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(true);
    });

    it('returns false when access_token is empty even with future expires_at', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: '',
          expires_at: new Date(Date.now() + 60 * 60 * 1000),
        })
      );
      await expect(service.isAuthenticated(INTEGRATION_ID)).resolves.toBe(
        false
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // getValidAccessToken — refresh decision matrix
  // ──────────────────────────────────────────────────────────────────────
  describe('getValidAccessToken refresh decision', () => {
    it('returns the cached access_token without refreshing when expires_at is in the future', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'still-valid',
          expires_at: new Date(Date.now() + 30 * 60 * 1000),
        })
      );

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('still-valid');
      // No refresh attempt — fetch must not be called
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('refreshes when expires_at is past and returns the new access_token', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'expired',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'fresh',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('fresh');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('refreshes when expires_at is missing but refresh_token is present', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'unknown-expiry',
          refresh_token: 'rt',
          expires_at: undefined,
          expires_in: undefined,
        })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'rotated',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('rotated');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('refreshes when expires_at is inside the 5-minute buffer even though it has not passed', async () => {
      // Regression: getValidAccessToken used to only refresh once ALREADY past
      // expires_at, so a token with a couple of minutes left was handed to the
      // API and 401'd mid-request. It must now honour the same 5-min buffer as
      // isAuthenticated and refresh proactively.
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'about-to-expire',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() + 2 * 60 * 1000), // 2 min → inside buffer
        })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          access_token: 'pre-refreshed',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('pre-refreshed');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('refreshes at most once when expires_at is missing (no per-call refresh storm)', async () => {
      // Regression: with no expires_at but a refresh_token, needsRefresh was
      // true on EVERY call → one network refresh per API request. The refreshed
      // token now carries a synthesized expires_at (helper defaults expires_in
      // to 3600s), so a single refresh is trusted thereafter.
      const { service, secureStorage } = buildHarness();

      // Stateful keychain: getPassword returns whatever setPassword last wrote,
      // so the refreshed token actually persists between calls.
      const store = new Map<string, string>();
      store.set(
        `${KEYCHAIN_SERVICE}:${INTEGRATION_ID}`,
        JSON.stringify(
          makeTokens({
            access_token: 'no-expiry',
            refresh_token: 'rt',
            expires_at: undefined,
            expires_in: undefined,
          })
        )
      );
      (
        secureStorage.getPassword as ReturnType<typeof vi.fn>
      ).mockImplementation(
        async (svc: string, account: string) =>
          store.get(`${svc}:${account}`) ?? null
      );
      (
        secureStorage.setPassword as ReturnType<typeof vi.fn>
      ).mockImplementation(
        async (svc: string, account: string, value: string) => {
          store.set(`${svc}:${account}`, value);
        }
      );

      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        json: async () => ({
          access_token: 'rotated',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      // First call refreshes once (unknown expiry + refresh_token present).
      const r1 = await service.getValidAccessToken(INTEGRATION_ID);
      expect(r1.success).toBe(true);
      expect(r1.data).toBe('rotated');
      expect(global.fetch).toHaveBeenCalledTimes(1);

      // Subsequent calls trust the now-dated token — no further refreshes.
      const r2 = await service.getValidAccessToken(INTEGRATION_ID);
      const r3 = await service.getValidAccessToken(INTEGRATION_ID);
      expect(r2.data).toBe('rotated');
      expect(r3.data).toBe('rotated');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('does NOT refresh when expires_at is missing and refresh_token is also missing', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'lone-access',
          refresh_token: undefined,
          expires_at: undefined,
          expires_in: undefined,
        })
      );

      const result = await service.getValidAccessToken(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(result.data).toBe('lone-access');
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Single-flight refresh — the headline Phase B invariant
  // ──────────────────────────────────────────────────────────────────────
  describe('single-flight refresh promise', () => {
    it('coalesces concurrent refreshTokens calls into one network refresh', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'expired',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      let resolveFetch: ((value: unknown) => void) | undefined;
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          })
      );

      const p1 = service.refreshTokens(INTEGRATION_ID);
      const p2 = service.refreshTokens(INTEGRATION_ID);

      await new Promise((r) => setImmediate(r));
      expect(global.fetch).toHaveBeenCalledTimes(1);

      resolveFetch!({
        ok: true,
        json: async () => ({
          access_token: 'shared-refresh',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.success).toBe(true);
      expect(r2.success).toBe(true);
      expect(r1.data?.access_token).toBe('shared-refresh');
      expect(r2.data?.access_token).toBe('shared-refresh');
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('coalesces concurrent getValidAccessToken calls into one network refresh', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'expired',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      // Hold the fetch open until we've launched all three callers, then
      // resolve. If the in-flight promise is shared, only one fetch ever
      // starts; if it's not, three fetches kick off in parallel.
      let resolveFetch: ((value: unknown) => void) | undefined;
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          })
      );

      const p1 = service.getValidAccessToken(INTEGRATION_ID);
      const p2 = service.getValidAccessToken(INTEGRATION_ID);
      const p3 = service.getValidAccessToken(INTEGRATION_ID);

      // All three should be pending; only one fetch in flight.
      // Yield once so the in-flight refresh attempts can start.
      await new Promise((r) => setImmediate(r));
      expect(global.fetch).toHaveBeenCalledTimes(1);

      resolveFetch!({
        ok: true,
        json: async () => ({
          access_token: 'shared',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      });

      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      expect(r1.data).toBe('shared');
      expect(r2.data).toBe('shared');
      expect(r3.data).toBe('shared');
      // Still only one HTTP call total
      expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    it('clears the in-flight entry on success so a later call refreshes again', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'expired',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'first-rotation',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'second-rotation',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        });

      const r1 = await service.getValidAccessToken(INTEGRATION_ID);
      const r2 = await service.getValidAccessToken(INTEGRATION_ID);

      expect(r1.data).toBe('first-rotation');
      expect(r2.data).toBe('second-rotation');
      // Two distinct HTTP refreshes — the cache was cleared between calls
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('clears the in-flight entry on failure so a retry can attempt a fresh refresh', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          access_token: 'expired',
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      // First refresh: 500 error → triggers the catch branch.
      // Second refresh: success → proves the failed promise was evicted.
      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          ok: false,
          text: async () => 'transient server error',
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'recovered',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        });

      const r1 = await service.getValidAccessToken(INTEGRATION_ID);
      expect(r1.success).toBe(false);

      const r2 = await service.getValidAccessToken(INTEGRATION_ID);
      expect(r2.success).toBe(true);
      expect(r2.data).toBe('recovered');
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it('isolates refresh state per integration_id', async () => {
      const { service, secureStorage } = buildHarness();
      // Two different integrations, both with expired tokens
      (
        secureStorage.getPassword as ReturnType<typeof vi.fn>
      ).mockImplementation(async (svc: string, account: string) => {
        if (svc !== KEYCHAIN_SERVICE) return null;
        if (account === 'a' || account === 'b') {
          return JSON.stringify(
            makeTokens({
              access_token: `expired-${account}`,
              refresh_token: `rt-${account}`,
              expires_at: new Date(Date.now() - 60 * 1000),
            })
          );
        }
        return null;
      });

      (global.fetch as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'fresh-a',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            access_token: 'fresh-b',
            token_type: 'Bearer',
            expires_in: 3600,
          }),
        });

      const [ra, rb] = await Promise.all([
        service.getValidAccessToken('a'),
        service.getValidAccessToken('b'),
      ]);

      expect(ra.data).toBe('fresh-a');
      expect(rb.data).toBe('fresh-b');
      // Two integrations → two refreshes (no cross-integration coalescing)
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Refresh error mapping
  // ──────────────────────────────────────────────────────────────────────
  describe('refresh error mapping', () => {
    it('surfaces OAUTH_REAUTH_REQUIRED when Google returns invalid_grant', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: false,
        text: async () =>
          JSON.stringify({
            error: 'invalid_grant',
            error_description: 'Token expired or revoked',
          }),
      });

      const result = await service.refreshTokens(INTEGRATION_ID);
      expect(result.success).toBe(false);
      expect(result.error).toContain('OAUTH_REAUTH_REQUIRED');
    });

    it('returns generic failure for non-JSON error responses', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: false,
        text: async () => 'Internal Server Error',
      });

      const result = await service.refreshTokens(INTEGRATION_ID);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Internal Server Error');
    });

    it('rejects refresh when no refresh_token is stored', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({
          refresh_token: undefined,
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      const result = await service.refreshTokens(INTEGRATION_ID);
      expect(result.success).toBe(false);
      expect(result.error).toContain('No refresh token');
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Generation-guarded persist (shared keychain with Calendar OAuthTokenProvider)
  // ──────────────────────────────────────────────────────────────────────
  describe('refreshTokens generation guard', () => {
    it('does not write a refreshed blob after the grant is deleted mid-refresh', async () => {
      const { service, secureStorage } = buildHarnessWithMapStorage();
      const { GmailOAuthTokenStore } =
        await import('../../../../../../src/plugins/gmail/services/oauth/GmailOAuthTokenStore');
      const sibling = new GmailOAuthTokenStore(secureStorage);
      await sibling.store(
        INTEGRATION_ID,
        makeTokens({
          refresh_token: 'rt',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      let finishRefresh!: (value: {
        ok: boolean;
        json: () => Promise<{
          access_token: string;
          expires_in: number;
          token_type: string;
        }>;
      }) => void;
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRefresh = resolve;
          })
      );

      const pending = service.refreshTokens(INTEGRATION_ID);
      await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

      // Sibling delete mirrors Gmail disconnect / Calendar wiping the shared blob
      // without hanging on Google's revoke endpoint while fetch is suspended.
      await sibling.delete(INTEGRATION_ID);
      finishRefresh({
        ok: true,
        json: async () => ({
          access_token: 'access-new',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      });

      const result = await pending;
      expect(result.success).toBe(false);
      expect(result.error).toContain(
        'OAuth credentials changed during refresh'
      );
      expect(await sibling.get(INTEGRATION_ID)).toBeNull();
    });

    it('does not overwrite a newer grant stored while refresh is in flight', async () => {
      const { service, secureStorage } = buildHarnessWithMapStorage();
      const { GmailOAuthTokenStore } =
        await import('../../../../../../src/plugins/gmail/services/oauth/GmailOAuthTokenStore');
      const sibling = new GmailOAuthTokenStore(secureStorage);
      await sibling.store(
        INTEGRATION_ID,
        makeTokens({
          refresh_token: 'rt-old',
          expires_at: new Date(Date.now() - 60 * 1000),
        })
      );

      let finishRefresh!: (value: {
        ok: boolean;
        json: () => Promise<{
          access_token: string;
          expires_in: number;
          token_type: string;
          refresh_token?: string;
        }>;
      }) => void;
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRefresh = resolve;
          })
      );

      const pending = service.refreshTokens(INTEGRATION_ID);
      await vi.waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

      await sibling.delete(INTEGRATION_ID);
      await sibling.store(
        INTEGRATION_ID,
        makeTokens({
          access_token: 'access-reconnected',
          refresh_token: 'rt-new',
        })
      );

      finishRefresh({
        ok: true,
        json: async () => ({
          access_token: 'access-stale',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      });

      const result = await pending;
      expect(result.success).toBe(false);
      const stored = await sibling.get(INTEGRATION_ID);
      expect(stored?.access_token).toBe('access-reconnected');
      expect(stored?.refresh_token).toBe('rt-new');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Disconnect — tokens deleted from keychain, integration status updated
  // ──────────────────────────────────────────────────────────────────────
  describe('disconnect', () => {
    it('deletes tokens from keychain and marks integration disconnected', async () => {
      const { service, entityService, secureStorage } = buildHarness();
      primeKeychainTokens(
        secureStorage,
        makeTokens({ refresh_token: 'rt-to-revoke' })
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
      });

      const result = await service.disconnect(INTEGRATION_ID);

      expect(result.success).toBe(true);
      expect(secureStorage.deletePassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID
      );
      expect(entityService.updateEntity).toHaveBeenCalledWith(
        INTEGRATION_ID,
        expect.objectContaining({
          status: 'disconnected',
          disconnected_at: expect.any(Date),
        })
      );
    });

    it('still completes disconnect when Google revoke endpoint fails (best-effort)', async () => {
      const { service, secureStorage } = buildHarness();
      primeKeychainTokens(secureStorage, makeTokens({ refresh_token: 'rt' }));
      (global.fetch as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('network down')
      );

      const result = await service.disconnect(INTEGRATION_ID);

      expect(result.success).toBe(true);
      // Tokens were still deleted locally
      expect(secureStorage.deletePassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        INTEGRATION_ID
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // onOAuthCompleted — RFC 8252 loopback completion bridge.
  //
  // Regression: the loopback flow exchanges the OAuth code entirely in the
  // main process, so the renderer never learned authorization succeeded and
  // its cached status stayed "not connected" after a real browser approval.
  // The IPC layer subscribes to this signal to forward it to the renderer.
  // ──────────────────────────────────────────────────────────────────────
  describe('onOAuthCompleted (loopback completion bridge)', () => {
    /**
     * Run startOAuthFlow (which registers the loopback callback), then invoke
     * the captured callback with the given data — mirroring what the real
     * OAuthRedirectHandler does when Google redirects to the loopback server.
     */
    async function driveLoopbackCallback(
      service: GmailOAuthService,
      callbackData: { code: string; state: string; error?: string }
    ): Promise<void> {
      const redirectHandler = (service as unknown as { redirectHandler: any })
        .redirectHandler;
      (
        redirectHandler.startLoopbackServer as ReturnType<typeof vi.fn>
      ).mockResolvedValue('http://127.0.0.1:54321/callback');
      let captured: ((d: unknown) => Promise<void>) | undefined;
      (
        redirectHandler.registerCallback as ReturnType<typeof vi.fn>
      ).mockImplementation(
        (_state: string, cb: (d: unknown) => Promise<void>) => {
          captured = cb;
        }
      );

      await service.startOAuthFlow({
        client_id: 'cid',
        client_secret: 'secret',
      });
      if (!captured) throw new Error('registerCallback was never invoked');
      return captured(callbackData);
    }

    it('notifies listeners after a successful loopback token exchange', async () => {
      const { service } = buildHarness();
      vi.spyOn(service, 'handleCallback').mockResolvedValue({
        success: true,
        data: {
          email: 'alex.sample@gmail.com',
          integration_id: INTEGRATION_ID,
        },
      });
      const listener = vi.fn();
      service.onOAuthCompleted(listener);

      await driveLoopbackCallback(service, { code: 'auth-code', state: 'st' });

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith({
        integration_id: INTEGRATION_ID,
        email: 'alex.sample@gmail.com',
        oauth_state: expect.any(String),
      });
    });

    // DW-201: a failed callback rejects so the host serves "Authorization
    // Failed", and emits a failure instead of a completion.
    it('rejects and signals a failure, not a completion, when the token exchange fails', async () => {
      const { service } = buildHarness();
      vi.spyOn(service, 'handleCallback').mockResolvedValue({
        success: false,
        error: 'token exchange failed',
      });
      const listener = vi.fn();
      const failed = vi.fn();
      service.onOAuthCompleted(listener);
      service.onOAuthFailed(failed);

      await expect(
        driveLoopbackCallback(service, { code: 'auth-code', state: 'st' })
      ).rejects.toThrow('token exchange failed');

      expect(listener).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledWith({
        integration_id: INTEGRATION_ID,
        oauth_state: expect.any(String),
        error: 'token exchange failed',
      });
    });

    it('rejects without exchanging when the callback carries an OAuth error', async () => {
      const { service } = buildHarness();
      const handleSpy = vi.spyOn(service, 'handleCallback');
      const listener = vi.fn();
      const failed = vi.fn();
      service.onOAuthCompleted(listener);
      service.onOAuthFailed(failed);

      await expect(
        driveLoopbackCallback(service, {
          code: '',
          state: 'st',
          error: 'access_denied',
        })
      ).rejects.toThrow(
        'Gmail authorization was not completed (access_denied)'
      );

      expect(handleSpy).not.toHaveBeenCalled();
      expect(listener).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledTimes(1);
    });

    it('keeps the flow going when a failure listener throws', async () => {
      const { service } = buildHarness();
      const later = vi.fn();
      service.onOAuthFailed(() => {
        throw new Error('listener boom');
      });
      service.onOAuthFailed(later);

      await expect(
        driveLoopbackCallback(service, {
          code: '',
          state: 'st',
          error: 'access_denied',
        })
      ).rejects.toThrow('access_denied');

      expect(later).toHaveBeenCalledTimes(1);
    });

    it('leaves a busy loopback slot running — it belongs to another flow', async () => {
      const { service, entityService } = buildHarness();
      const redirectHandler = (service as unknown as { redirectHandler: any })
        .redirectHandler;
      (
        redirectHandler.startLoopbackServer as ReturnType<typeof vi.fn>
      ).mockRejectedValueOnce(new Error(LOOPBACK_BUSY_MESSAGE));

      const result = await service.startOAuthFlow({
        client_id: 'cid',
        client_secret: 'secret',
      });

      expect(result.success).toBe(false);
      expect(redirectHandler.stopLoopbackServer).not.toHaveBeenCalled();
      // DW-278 — the slot is checked first: no entity read or write, no
      // attempt recorded, so a live attempt elsewhere is left alone.
      expect(entityService.queryEntities).not.toHaveBeenCalled();
      expect(entityService.updateEntity).not.toHaveBeenCalled();
      expect(redirectHandler.registerCallback).not.toHaveBeenCalled();
      expect(redirectHandler.unregisterCallback).not.toHaveBeenCalled();
    });

    it('stops the loopback server it started when a later step fails', async () => {
      const { service } = buildHarness();
      const redirectHandler = (service as unknown as { redirectHandler: any })
        .redirectHandler;
      (
        redirectHandler.startLoopbackServer as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce('http://127.0.0.1:54321/callback');
      // Any step after the server is up (here: callback registration) fails.
      // (`shell` cannot be retuned from here: the global electron mock wins.)
      (
        redirectHandler.registerCallback as ReturnType<typeof vi.fn>
      ).mockImplementationOnce(() => {
        throw new Error('callback registry unavailable');
      });

      const result = await service.startOAuthFlow({
        client_id: 'cid',
        client_secret: 'secret',
      });

      expect(result.success).toBe(false);
      expect(redirectHandler.stopLoopbackServer).toHaveBeenCalledTimes(1);
    });

    it('stops notifying after unsubscribe', async () => {
      const { service } = buildHarness();
      vi.spyOn(service, 'handleCallback').mockResolvedValue({
        success: true,
        data: {
          email: 'alex.sample@gmail.com',
          integration_id: INTEGRATION_ID,
        },
      });
      const listener = vi.fn();
      service.onOAuthCompleted(listener)();

      await driveLoopbackCallback(service, { code: 'auth-code', state: 'st' });

      expect(listener).not.toHaveBeenCalled();
    });

    it('stops signalling failures after unsubscribe', async () => {
      const { service } = buildHarness();
      const failed = vi.fn();
      service.onOAuthFailed(failed)();

      await expect(
        driveLoopbackCallback(service, { code: '', state: 'st' })
      ).rejects.toThrow('missing_code');

      expect(failed).not.toHaveBeenCalled();
    });

    // A duplicate loopback GET (reload / re-send) must not re-enter while the
    // first exchange is in flight: the host answers it as an invalid state
    // only once the callback is gone.
    it('unregisters its callback before the exchange settles', async () => {
      const { service } = buildHarness();
      const redirectHandler = (service as unknown as { redirectHandler: any })
        .redirectHandler;
      let settle: (value: {
        success: true;
        data: { email: string; integration_id: string };
      }) => void = () => undefined;
      const handleSpy = vi.spyOn(service, 'handleCallback').mockReturnValue(
        new Promise((resolve) => {
          settle = resolve;
        })
      );

      const pending = driveLoopbackCallback(service, {
        code: 'auth-code',
        state: 'st',
      });
      await vi.waitFor(() => expect(handleSpy).toHaveBeenCalled());

      const [registeredState] =
        redirectHandler.registerCallback.mock.calls.at(-1);
      expect(redirectHandler.unregisterCallback).toHaveBeenCalledWith(
        registeredState
      );

      settle({
        success: true,
        data: {
          email: 'alex.sample@gmail.com',
          integration_id: INTEGRATION_ID,
        },
      });
      await expect(pending).resolves.toBeUndefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Callback races — reconnect must not lose a live grant; Disconnect
  // must win over a late or mid-flight Google tab.
  // ──────────────────────────────────────────────────────────────────────
  describe('handleCallback grant safety', () => {
    const OLD_TOKENS = makeTokens({
      access_token: 'ya29.old',
      refresh_token: '1//old',
    });

    interface LiveHarness extends Harness {
      keychain: Map<string, string>;
      entity: {
        id: string;
        properties: {
          provider: string;
          status: string;
          client_id: string;
          redirect_uri: string;
        };
      };
    }

    function buildLiveHarness(
      consentGate: GmailConsentGate = async () => null
    ): LiveHarness {
      const keychain = new Map<string, string>();
      const settings = new Map<string, unknown>();
      const entity = {
        id: INTEGRATION_ID,
        properties: {
          provider: 'gmail',
          status: 'connected',
          client_id: 'test-client-id',
          redirect_uri: 'http://127.0.0.1:54321/callback',
        },
      };

      const entityService = {
        createEntity: vi.fn().mockImplementation(async () => ({
          success: true,
          data: { id: 'consent-1', properties: {} },
        })),
        getEntity: vi.fn().mockImplementation(async () => ({
          success: true,
          data: {
            id: entity.id,
            properties: { ...entity.properties },
          },
        })),
        updateEntity: vi.fn().mockImplementation(async (_id, patch) => {
          entity.properties = { ...entity.properties, ...patch };
          return { success: true };
        }),
        queryEntities: vi.fn().mockImplementation(async () => ({
          success: true,
          data: { entities: [entity] },
        })),
        deleteEntity: vi.fn().mockResolvedValue({ success: true }),
      } as unknown as EntityService;

      const settingsService = {
        getSetting: vi.fn().mockImplementation(async (key: string) => {
          if (!settings.has(key)) return { success: false };
          return { success: true, data: settings.get(key) };
        }),
        setSetting: vi
          .fn()
          .mockImplementation(
            async (entry: { key: string; value: unknown }) => {
              settings.set(entry.key, entry.value);
              return { success: true };
            }
          ),
        deleteSetting: vi.fn().mockImplementation(async (key: string) => {
          settings.delete(key);
          return { success: true };
        }),
      } as unknown as SettingsService;

      const secureStorage: SecureStorage = {
        setPassword: vi
          .fn()
          .mockImplementation(
            async (service: string, account: string, password: string) => {
              keychain.set(`${service}:${account}`, password);
            }
          ),
        getPassword: vi
          .fn()
          .mockImplementation(
            async (service: string, account: string) =>
              keychain.get(`${service}:${account}`) ?? null
          ),
        deletePassword: vi
          .fn()
          .mockImplementation(async (service: string, account: string) => {
            keychain.delete(`${service}:${account}`);
            return true;
          }),
      };

      return {
        service: new GmailOAuthService(
          entityService,
          settingsService,
          secureStorage,
          consentGate
        ),
        entityService,
        settingsService,
        secureStorage,
        keychain,
        entity,
      };
    }

    function storedGrant(h: LiveHarness): OAuthTokens | null {
      const raw = h.keychain.get(`${KEYCHAIN_SERVICE}:${INTEGRATION_ID}`);
      return raw ? (JSON.parse(raw) as OAuthTokens) : null;
    }

    function routeGoogleFetch(opts?: {
      tokenOk?: boolean;
      userInfoOk?: boolean;
      userInfoHold?: Promise<void>;
    }): void {
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
        async (url: string) => {
          const href = String(url);
          if (href.includes('/token')) {
            if (opts?.tokenOk === false) {
              return { ok: false, status: 400, text: async () => 'bad code' };
            }
            return {
              ok: true,
              json: async () => ({
                access_token: 'ya29.new',
                refresh_token: '1//new',
                token_type: 'Bearer',
                expires_in: 3600,
              }),
            };
          }
          if (href.includes('/userinfo')) {
            if (opts?.userInfoHold) await opts.userInfoHold;
            if (opts?.userInfoOk === false) {
              return { ok: false, text: async () => 'userinfo failed' };
            }
            return {
              ok: true,
              json: async () => ({
                email: 'user@gmail.com',
                id: 'g-1',
                name: 'User',
              }),
            };
          }
          if (href.includes('accounts.google.com/o/oauth2/revoke')) {
            return { ok: true };
          }
          return { ok: false, text: async () => 'unexpected' };
        }
      );
    }

    async function startReconnect(h: LiveHarness): Promise<string> {
      const redirectHandler = (
        h.service as unknown as {
          redirectHandler: {
            startLoopbackServer: ReturnType<typeof vi.fn>;
          };
        }
      ).redirectHandler;
      redirectHandler.startLoopbackServer.mockResolvedValue(
        'http://127.0.0.1:54321/callback'
      );
      h.keychain.set(
        `${KEYCHAIN_SERVICE}:${INTEGRATION_ID}`,
        JSON.stringify(OLD_TOKENS)
      );
      const start = await h.service.startOAuthFlow({
        client_id: 'cid',
        client_secret: 'secret',
      });
      if (!start.success || !start.data) {
        throw new Error(start.error || 'startOAuthFlow failed');
      }
      return start.data.state;
    }

    it('does not overwrite a live grant when /userinfo fails after token exchange', async () => {
      const h = buildLiveHarness();
      routeGoogleFetch({ userInfoOk: false });
      const state = await startReconnect(h);

      const result = await h.service.handleCallback('auth-code', state);

      expect(result.success).toBe(false);
      expect(storedGrant(h)?.refresh_token).toBe('1//old');
      expect(h.entity.properties.status).toBe('pending');
    });

    it('restores the previous grant when mark-connected fails after store', async () => {
      const h = buildLiveHarness();
      routeGoogleFetch();
      const state = await startReconnect(h);
      (
        h.entityService.updateEntity as ReturnType<typeof vi.fn>
      ).mockImplementation(async (_id: string, patch: { status?: string }) => {
        if (patch.status === 'connected') {
          return { success: false, error: 'disk full' };
        }
        h.entity.properties = { ...h.entity.properties, ...patch };
        return { success: true };
      });

      const result = await h.service.handleCallback('auth-code', state);

      expect(result.success).toBe(false);
      expect(storedGrant(h)?.refresh_token).toBe('1//old');
    });

    it('cancels an in-flight reconnect so a later callback cannot restore the grant', async () => {
      const h = buildLiveHarness();
      routeGoogleFetch();
      const state = await startReconnect(h);

      expect(await h.service.disconnect(INTEGRATION_ID)).toEqual({
        success: true,
      });
      expect(storedGrant(h)).toBeNull();
      expect(h.entity.properties.status).toBe('disconnected');

      const late = await h.service.handleCallback('late-code', state);
      expect(late.success).toBe(false);
      expect(storedGrant(h)).toBeNull();
      expect(h.entity.properties.status).toBe('disconnected');
    });

    it('does not store tokens when Disconnect lands during /userinfo', async () => {
      const h = buildLiveHarness();
      let releaseUserInfo: () => void = () => undefined;
      const userInfoHold = new Promise<void>((resolve) => {
        releaseUserInfo = resolve;
      });
      routeGoogleFetch({ userInfoHold });
      const state = await startReconnect(h);

      const pending = h.service.handleCallback('auth-code', state);
      await h.service.disconnect(INTEGRATION_ID);
      releaseUserInfo();

      const result = await pending;
      expect(result.success).toBe(false);
      expect(storedGrant(h)).toBeNull();
      expect(h.entity.properties.status).toBe('disconnected');
    });

    it('does not write a refreshed blob after Disconnect', async () => {
      const h = buildLiveHarness();
      let releaseRefresh: () => void = () => undefined;
      const refreshHold = new Promise<void>((resolve) => {
        releaseRefresh = resolve;
      });
      h.keychain.set(
        `${KEYCHAIN_SERVICE}:${INTEGRATION_ID}`,
        JSON.stringify(
          makeTokens({
            access_token: 'ya29.expiring',
            refresh_token: '1//old',
            expires_at: new Date(Date.now() - 1000),
          })
        )
      );
      (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
        async (url: string) => {
          const href = String(url);
          if (href.includes('/token')) {
            await refreshHold;
            return {
              ok: true,
              json: async () => ({
                access_token: 'ya29.refreshed',
                refresh_token: '1//rotated',
                token_type: 'Bearer',
                expires_in: 3600,
              }),
            };
          }
          if (href.includes('accounts.google.com/o/oauth2/revoke')) {
            return { ok: true };
          }
          return { ok: false, text: async () => 'unexpected' };
        }
      );

      const pending = h.service.refreshTokens(INTEGRATION_ID);
      await h.service.disconnect(INTEGRATION_ID);
      releaseRefresh();

      const result = await pending;
      expect(result.success).toBe(false);
      expect(storedGrant(h)).toBeNull();
    });

    // ────────────────────────────────────────────────────────────────────
    // DW-201 — a loopback attempt that ends without a grant is released,
    // its status settled, the renderer signalled, and the host told to
    // serve "Authorization Failed" (the handler rejects).
    // ────────────────────────────────────────────────────────────────────
    describe('loopback failure release (DW-201)', () => {
      type LoopbackHandler = (data: {
        code: string;
        state: string;
        error?: string;
      }) => Promise<void>;

      function redirectMock(h: LiveHarness) {
        return (
          h.service as unknown as {
            redirectHandler: {
              startLoopbackServer: ReturnType<typeof vi.fn>;
              registerCallback: ReturnType<typeof vi.fn>;
              unregisterCallback: ReturnType<typeof vi.fn>;
              stopLoopbackServer: ReturnType<typeof vi.fn>;
            };
          }
        ).redirectHandler;
      }

      /** Start an attempt and return its state plus the registered handler. */
      async function startAttempt(
        h: LiveHarness,
        opts: { firstTime?: boolean } = {}
      ): Promise<{ state: string; loopback: LoopbackHandler }> {
        if (opts.firstTime) {
          h.entity.properties = { ...h.entity.properties, status: 'pending' };
        } else {
          h.keychain.set(
            `${KEYCHAIN_SERVICE}:${INTEGRATION_ID}`,
            JSON.stringify(OLD_TOKENS)
          );
        }
        const redirect = redirectMock(h);
        redirect.startLoopbackServer.mockResolvedValue(
          'http://127.0.0.1:54321/callback'
        );
        const start = await h.service.startOAuthFlow({
          client_id: 'cid',
          client_secret: 'secret',
        });
        if (!start.success || !start.data) {
          throw new Error(start.error || 'startOAuthFlow failed');
        }
        const call = redirect.registerCallback.mock.calls.findLast(
          ([registered]) => registered === start.data!.state
        );
        if (!call) throw new Error('loopback callback was not registered');
        return { state: start.data.state, loopback: call[1] };
      }

      function stateRecordExists(h: LiveHarness, state: string): boolean {
        return h.keychain.has(`PersonalFlow-Gmail-OAuth-State:${state}`);
      }

      function statusWrites(h: LiveHarness): unknown[] {
        return (
          h.entityService.updateEntity as ReturnType<typeof vi.fn>
        ).mock.calls
          .map(([, patch]) => (patch as { status?: unknown }).status)
          .filter((status) => status !== undefined);
      }

      it('provider denied: releases the attempt, marks error, signals and rejects', async () => {
        const h = buildLiveHarness();
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        const handleSpy = vi.spyOn(h.service, 'handleCallback');
        const failed = vi.fn();
        const completed = vi.fn();
        h.service.onOAuthFailed(failed);
        h.service.onOAuthCompleted(completed);
        const redirect = redirectMock(h);
        vi.mocked(h.entityService.getEntity).mockClear();
        vi.mocked(h.settingsService.getSetting).mockClear();
        vi.mocked(h.secureStorage.getPassword).mockClear();

        await expect(
          loopback({ code: '', state, error: 'access_denied' })
        ).rejects.toThrow(
          'Gmail authorization was not completed (access_denied)'
        );

        expect(handleSpy).not.toHaveBeenCalled();
        expect(h.entity.properties.status).toBe('error');
        expect(redirect.unregisterCallback).toHaveBeenCalledWith(state);
        expect(redirect.stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(stateRecordExists(h, state)).toBe(false);
        expect(h.settingsService.deleteSetting).toHaveBeenCalledWith(
          `oauth_state_${state}`
        );
        expect(failed).toHaveBeenCalledWith({
          integration_id: INTEGRATION_ID,
          oauth_state: state,
          error: 'Gmail authorization was not completed (access_denied)',
        });
        expect(completed).not.toHaveBeenCalled();
        // The failure path reads nothing back.
        expect(h.entityService.getEntity).not.toHaveBeenCalled();
        expect(h.settingsService.getSetting).not.toHaveBeenCalled();
        expect(h.secureStorage.getPassword).not.toHaveBeenCalled();
      });

      it('no code and no error: same release with reason missing_code', async () => {
        const h = buildLiveHarness();
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(loopback({ code: '', state })).rejects.toThrow(
          'Gmail authorization was not completed (missing_code)'
        );

        expect(h.entity.properties.status).toBe('error');
        expect(redirectMock(h).stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(failed).toHaveBeenCalledWith(
          expect.objectContaining({
            oauth_state: state,
            error: 'Gmail authorization was not completed (missing_code)',
          })
        );
      });

      it('consent refused at callback: forwards the gate code, no fetch, no keychain read', async () => {
        // The service consults the gate only at callback (start is gated at
        // the IPC handler), so a refusing gate models consent withdrawn
        // after start.
        const gate = vi.fn().mockResolvedValue({
          error: 'Consent for Gmail is missing or has been withdrawn',
          code: CONSENT_REQUIRED_CODE,
        });
        const h = buildLiveHarness(gate);
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);
        vi.mocked(h.secureStorage.getPassword).mockClear();
        vi.mocked(h.settingsService.getSetting).mockClear();

        await expect(loopback({ code: 'auth-code', state })).rejects.toThrow(
          'Consent for Gmail is missing or has been withdrawn'
        );

        expect(global.fetch).not.toHaveBeenCalled();
        expect(h.secureStorage.getPassword).not.toHaveBeenCalled();
        expect(h.settingsService.getSetting).not.toHaveBeenCalled();
        expect(h.entity.properties.status).toBe('error');
        expect(redirectMock(h).stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(stateRecordExists(h, state)).toBe(false);
        expect(failed).toHaveBeenCalledWith({
          integration_id: INTEGRATION_ID,
          oauth_state: state,
          error: 'Consent for Gmail is missing or has been withdrawn',
          code: CONSENT_REQUIRED_CODE,
        });
      });

      it('invalid or expired state: signals the state error', async () => {
        const h = buildLiveHarness();
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        await h.settingsService.deleteSetting(`oauth_state_${state}`);
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(loopback({ code: 'auth-code', state })).rejects.toThrow(
          'Invalid or expired OAuth state'
        );

        expect(failed).toHaveBeenCalledWith({
          integration_id: INTEGRATION_ID,
          oauth_state: state,
          error: 'Invalid or expired OAuth state',
        });
        expect(h.entity.properties.status).toBe('error');
      });

      it('token exchange error: signals the exchange error and keeps no tokens', async () => {
        const h = buildLiveHarness();
        routeGoogleFetch({ tokenOk: false });
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(loopback({ code: 'auth-code', state })).rejects.toThrow(
          'Token exchange failed'
        );

        expect(storedGrant(h)).toBeNull();
        expect(h.entity.properties.status).toBe('error');
        expect(failed).toHaveBeenCalledWith(
          expect.objectContaining({ error: 'Token exchange failed' })
        );
      });

      it('failed reconnect: writes connected back, never error, and keeps the old grant', async () => {
        const h = buildLiveHarness();
        routeGoogleFetch({ tokenOk: false });
        const { state, loopback } = await startAttempt(h);
        expect(h.entity.properties.status).toBe('pending');

        await expect(loopback({ code: 'auth-code', state })).rejects.toThrow(
          'Token exchange failed'
        );

        expect(h.entity.properties.status).toBe('connected');
        expect(statusWrites(h)).not.toContain('error');
        expect(storedGrant(h)?.refresh_token).toBe('1//old');
      });

      it('denied reconnect: writes connected back', async () => {
        const h = buildLiveHarness();
        const { state, loopback } = await startAttempt(h);

        await expect(
          loopback({ code: '', state, error: 'access_denied' })
        ).rejects.toThrow('access_denied');

        expect(h.entity.properties.status).toBe('connected');
        expect(statusWrites(h)).not.toContain('error');
      });

      it('attempt replaced by a newer one: no status write, still releases and signals', async () => {
        const h = buildLiveHarness();
        const first = await startAttempt(h, { firstTime: true });
        const second = await startAttempt(h, { firstTime: true });
        const redirect = redirectMock(h);
        redirect.unregisterCallback.mockClear();
        vi.mocked(h.entityService.updateEntity).mockClear();
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(
          first.loopback({
            code: '',
            state: first.state,
            error: 'access_denied',
          })
        ).rejects.toThrow('access_denied');

        expect(statusWrites(h)).toEqual([]);
        expect(h.entity.properties.status).toBe('pending');
        expect(redirect.unregisterCallback).toHaveBeenCalledWith(first.state);
        expect(redirect.unregisterCallback).not.toHaveBeenCalledWith(
          second.state
        );
        expect(redirect.stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(failed).toHaveBeenCalledWith(
          expect.objectContaining({ oauth_state: first.state })
        );
        // The newer attempt is still live and can still complete.
        routeGoogleFetch();
        const completed = await h.service.handleCallback(
          'auth-code',
          second.state
        );
        expect(completed.success).toBe(true);
      });

      it('attempt cancelled by Disconnect: disconnected status stands', async () => {
        const h = buildLiveHarness();
        (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
          ok: true,
        });
        const { state, loopback } = await startAttempt(h);
        await h.service.disconnect(INTEGRATION_ID);
        const redirect = redirectMock(h);
        redirect.unregisterCallback.mockClear();
        vi.mocked(h.entityService.updateEntity).mockClear();
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(
          loopback({ code: '', state, error: 'access_denied' })
        ).rejects.toThrow('access_denied');

        expect(statusWrites(h)).toEqual([]);
        expect(h.entity.properties.status).toBe('disconnected');
        expect(redirect.unregisterCallback).toHaveBeenCalledWith(state);
        expect(redirect.stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(failed).toHaveBeenCalledTimes(1);
      });

      it('a failing status write is logged, never thrown: still releases, signals and rejects', async () => {
        const h = buildLiveHarness();
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        vi.mocked(h.entityService.updateEntity).mockRejectedValue(
          new Error('db locked')
        );
        vi.mocked(h.settingsService.deleteSetting).mockRejectedValue(
          new Error('settings gone')
        );
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        await expect(
          loopback({ code: '', state, error: 'access_denied' })
        ).rejects.toThrow('Gmail authorization was not completed');

        expect(redirectMock(h).unregisterCallback).toHaveBeenCalledWith(state);
        expect(redirectMock(h).stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(failed).toHaveBeenCalledTimes(1);
      });

      // ──────────────────────────────────────────────────────────────────
      // DW-278 — a failed start releases only its own attempt.
      // ──────────────────────────────────────────────────────────────────
      it('busy slot while an attempt is live: second start fails, the live attempt still completes', async () => {
        const h = buildLiveHarness();
        const first = await startAttempt(h, { firstTime: true });
        const redirect = redirectMock(h);
        redirect.startLoopbackServer.mockRejectedValueOnce(
          new Error(LOOPBACK_BUSY_MESSAGE)
        );
        redirect.unregisterCallback.mockClear();
        vi.mocked(h.entityService.updateEntity).mockClear();
        vi.mocked(h.entityService.queryEntities).mockClear();

        const second = await h.service.startOAuthFlow({
          client_id: 'cid',
          client_secret: 'secret',
        });

        expect(second.success).toBe(false);
        expect(second.error).toBe(LOOPBACK_BUSY_MESSAGE);
        expect(h.entityService.queryEntities).not.toHaveBeenCalled();
        expect(h.entityService.updateEntity).not.toHaveBeenCalled();
        expect(redirect.unregisterCallback).not.toHaveBeenCalled();
        expect(redirect.stopLoopbackServer).not.toHaveBeenCalled();
        expect(stateRecordExists(h, first.state)).toBe(true);
        routeGoogleFetch();
        await expect(
          first.loopback({ code: 'auth-code', state: first.state })
        ).resolves.toBeUndefined();
        expect(h.entity.properties.status).toBe('connected');
      });

      it('browser fails to open: releases only this attempt, settles the entity, stops its server', async () => {
        const h = buildLiveHarness();
        h.entity.properties = { ...h.entity.properties, status: 'pending' };
        const redirect = redirectMock(h);
        redirect.startLoopbackServer.mockResolvedValue(
          'http://127.0.0.1:54321/callback'
        );
        vi.mocked(shell.openExternal).mockRejectedValueOnce(
          new Error('no default browser')
        );
        const failed = vi.fn();
        h.service.onOAuthFailed(failed);

        const result = await h.service.startOAuthFlow({
          client_id: 'cid',
          client_secret: 'secret',
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Failed to open OAuth URL in browser');
        const [state] = redirect.registerCallback.mock.calls.at(-1) as [string];
        expect(redirect.unregisterCallback).toHaveBeenCalledWith(state);
        expect(stateRecordExists(h, state)).toBe(false);
        expect(h.entity.properties.status).toBe('error');
        expect(redirect.stopLoopbackServer).toHaveBeenCalledTimes(1);
        // A start failure is returned, not signalled as a loopback outcome.
        expect(failed).not.toHaveBeenCalled();
      });

      it('browser fails to open on a reconnect: the entity goes back to connected', async () => {
        const h = buildLiveHarness();
        redirectMock(h).startLoopbackServer.mockResolvedValue(
          'http://127.0.0.1:54321/callback'
        );
        vi.mocked(shell.openExternal).mockRejectedValueOnce(
          new Error('no default browser')
        );

        const result = await h.service.startOAuthFlow({
          client_id: 'cid',
          client_secret: 'secret',
        });

        expect(result.success).toBe(false);
        expect(h.entity.properties.status).toBe('connected');
        expect(statusWrites(h)).not.toContain('error');
      });

      it.each([
        ['first connect', 'pending', 'error'],
        ['reconnect', 'connected', 'connected'],
      ] as const)(
        'client-secret keychain write fails on a %s: the entity is settled, never left pending',
        async (_label, before, after) => {
          const h = buildLiveHarness();
          h.entity.properties = { ...h.entity.properties, status: before };
          redirectMock(h).startLoopbackServer.mockResolvedValue(
            'http://127.0.0.1:54321/callback'
          );
          vi.mocked(h.secureStorage.setPassword).mockRejectedValueOnce(
            new Error('keychain locked')
          );

          const result = await h.service.startOAuthFlow({
            client_id: 'cid',
            client_secret: 'secret',
          });

          expect(result).toEqual({ success: false, error: 'keychain locked' });
          expect(h.entity.properties.status).toBe(after);
          expect(redirectMock(h).stopLoopbackServer).toHaveBeenCalledTimes(1);
        }
      );

      it('entity write fails: stops its server and leaves no attempt state behind', async () => {
        const h = buildLiveHarness();
        const redirect = redirectMock(h);
        redirect.startLoopbackServer.mockResolvedValue(
          'http://127.0.0.1:54321/callback'
        );
        vi.mocked(h.entityService.queryEntities).mockRejectedValueOnce(
          new Error('db locked')
        );

        const result = await h.service.startOAuthFlow({
          client_id: 'cid',
          client_secret: 'secret',
        });

        expect(result).toEqual({ success: false, error: 'db locked' });
        expect(redirect.stopLoopbackServer).toHaveBeenCalledTimes(1);
        expect(redirect.registerCallback).not.toHaveBeenCalled();
        expect(h.settingsService.setSetting).not.toHaveBeenCalled();
        expect(
          [...h.keychain.keys()].some((key) =>
            key.startsWith('PersonalFlow-Gmail-OAuth-State:')
          )
        ).toBe(false);
      });

      // ──────────────────────────────────────────────────────────────────
      // DW-277 — the abandon timer ends an attempt nobody answered.
      // ──────────────────────────────────────────────────────────────────
      describe('abandon timer (DW-277)', () => {
        beforeEach(() => {
          vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        });

        afterEach(() => {
          vi.clearAllTimers();
          vi.useRealTimers();
        });

        it('fires once at the loopback timeout: releases, leaves the server to the host, signals the timeout', async () => {
          const h = buildLiveHarness();
          const { state } = await startAttempt(h, { firstTime: true });
          const redirect = redirectMock(h);
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);

          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS - 1);
          expect(failed).not.toHaveBeenCalled();
          await vi.advanceTimersByTimeAsync(1);
          await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));

          expect(failed).toHaveBeenCalledWith({
            integration_id: INTEGRATION_ID,
            oauth_state: state,
            error: GMAIL_OAUTH_TIMEOUT_ERROR,
            code: GMAIL_OAUTH_TIMEOUT_CODE,
          });
          expect(redirect.unregisterCallback).toHaveBeenCalledWith(state);
          expect(stateRecordExists(h, state)).toBe(false);
          expect(h.entity.properties.status).toBe('error');
          // The host auto-stops its own server at the same mark.
          expect(redirect.stopLoopbackServer).not.toHaveBeenCalled();

          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
          expect(failed).toHaveBeenCalledTimes(1);
        });

        it('an approved sign-in whose exchange runs past the deadline still completes, never times out', async () => {
          const h = buildLiveHarness();
          routeGoogleFetch();
          const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
          const route = fetchMock.getMockImplementation() as (
            url: string
          ) => Promise<unknown>;
          let releaseToken!: () => void;
          const tokenHeld = new Promise<void>((resolve) => {
            releaseToken = resolve;
          });
          fetchMock.mockImplementation(async (url: string) => {
            if (String(url).includes('/token')) await tokenHeld;
            return route(url);
          });
          const { state, loopback } = await startAttempt(h, {
            firstTime: true,
          });
          const failed = vi.fn();
          const completed = vi.fn();
          h.service.onOAuthFailed(failed);
          h.service.onOAuthCompleted(completed);

          const pending = loopback({ code: 'auth-code', state });
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS + 1000);
          releaseToken();
          await expect(pending).resolves.toBeUndefined();

          expect(failed).not.toHaveBeenCalledWith(
            expect.objectContaining({ code: GMAIL_OAUTH_TIMEOUT_CODE })
          );
          expect(failed).not.toHaveBeenCalled();
          expect(h.entity.properties.status).toBe('connected');
          expect(completed).toHaveBeenCalledTimes(1);
        });

        it('a failed second Connect (busy slot) leaves the live attempt armed: it times out exactly once', async () => {
          const h = buildLiveHarness();
          const first = await startAttempt(h, { firstTime: true });
          redirectMock(h).startLoopbackServer.mockRejectedValueOnce(
            new Error(LOOPBACK_BUSY_MESSAGE)
          );
          const second = await h.service.startOAuthFlow({
            client_id: 'cid',
            client_secret: 'secret',
          });
          expect(second.success).toBe(false);
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);

          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
          await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

          expect(failed).toHaveBeenCalledTimes(1);
          expect(failed).toHaveBeenCalledWith(
            expect.objectContaining({
              oauth_state: first.state,
              code: GMAIL_OAUTH_TIMEOUT_CODE,
            })
          );
          expect(h.entity.properties.status).toBe('error');
        });

        it('a second Connect on a connected account keeps its reconnect status: timeout puts connected back', async () => {
          const h = buildLiveHarness();
          await startAttempt(h);
          // The first start already flipped the entity to `pending`.
          expect(h.entity.properties.status).toBe('pending');
          const second = await startAttempt(h);
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);

          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
          await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));

          expect(failed).toHaveBeenCalledWith(
            expect.objectContaining({ oauth_state: second.state })
          );
          expect(h.entity.properties.status).toBe('connected');
          expect(statusWrites(h)).not.toContain('error');
        });

        it('dispose (plugin unload) cancels pending timers: nothing fires afterwards', async () => {
          const h = buildLiveHarness();
          await startAttempt(h, { firstTime: true });
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);
          vi.mocked(h.entityService.updateEntity).mockClear();

          h.service.dispose();
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS * 2);

          expect(failed).not.toHaveBeenCalled();
          expect(h.entityService.updateEntity).not.toHaveBeenCalled();
        });

        it("is unref'd so a pending sign-in never keeps the app alive", async () => {
          const unref = vi.fn();
          const realSetTimeout = globalThis.setTimeout;
          const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
            fn: () => void,
            ms?: number
          ) => {
            const handle = realSetTimeout(fn, ms);
            if (ms === LOOPBACK_SERVER_TIMEOUT_MS) {
              return Object.assign(handle, { unref });
            }
            return handle;
          }) as typeof setTimeout);
          const h = buildLiveHarness();
          await startAttempt(h, { firstTime: true });
          spy.mockRestore();

          expect(unref).toHaveBeenCalledTimes(1);
        });

        it.each([
          ['a denial', { code: '', error: 'access_denied' }],
          ['a success', { code: 'auth-code' }],
        ] as const)(
          'is cleared by %s: no timeout afterwards',
          async (_label, data) => {
            const h = buildLiveHarness();
            routeGoogleFetch();
            const { state, loopback } = await startAttempt(h, {
              firstTime: true,
            });
            const failed = vi.fn();
            h.service.onOAuthFailed(failed);

            await loopback({ ...data, state }).catch(() => undefined);
            failed.mockClear();
            await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

            expect(failed).not.toHaveBeenCalled();
          }
        );

        it('is cleared by Disconnect: no timeout, disconnected stands', async () => {
          const h = buildLiveHarness();
          (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: true,
          });
          await startAttempt(h);
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);

          await h.service.disconnect(INTEGRATION_ID);
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

          expect(failed).not.toHaveBeenCalled();
          expect(h.entity.properties.status).toBe('disconnected');
        });

        it('is cleared when a newer attempt replaces it: only the newer one times out', async () => {
          const h = buildLiveHarness();
          const first = await startAttempt(h, { firstTime: true });
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
          const second = await startAttempt(h, { firstTime: true });
          const failed = vi.fn();
          h.service.onOAuthFailed(failed);

          expect(redirectMock(h).unregisterCallback).toHaveBeenCalledWith(
            first.state
          );
          expect(stateRecordExists(h, first.state)).toBe(false);
          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
          expect(failed).not.toHaveBeenCalled();

          await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
          await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
          expect(failed).toHaveBeenCalledWith(
            expect.objectContaining({ oauth_state: second.state })
          );
        });
      });

      it('success is unchanged: completion signalled, no failure, host stops the server', async () => {
        const h = buildLiveHarness();
        routeGoogleFetch();
        const { state, loopback } = await startAttempt(h, {
          firstTime: true,
        });
        const failed = vi.fn();
        const completed = vi.fn();
        h.service.onOAuthFailed(failed);
        h.service.onOAuthCompleted(completed);

        await expect(
          loopback({ code: 'auth-code', state })
        ).resolves.toBeUndefined();

        expect(h.entity.properties.status).toBe('connected');
        expect(completed).toHaveBeenCalledWith({
          integration_id: INTEGRATION_ID,
          email: 'user@gmail.com',
          oauth_state: state,
        });
        expect(failed).not.toHaveBeenCalled();
        expect(redirectMock(h).stopLoopbackServer).not.toHaveBeenCalled();
      });
    });
  });
});
