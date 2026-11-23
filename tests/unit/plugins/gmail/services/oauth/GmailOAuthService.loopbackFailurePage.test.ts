// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-201 / DW-203 — what the BROWSER sees at the end of a Gmail loopback
 * OAuth attempt, driven over real HTTP.
 *
 * The real `OAuthRedirectHandler` serves the page from whether the registered
 * handler resolves (200 "Authorization Successful") or rejects (500
 * "Authorization Failed"). Before DW-201 the Gmail handler resolved on a
 * denial or a failed callback, so the user was told "Authorization
 * Successful" while the Integration stayed `pending`. Unit tests that call the
 * captured handler directly cannot see that page; this suite pairs the real
 * host with the real `GmailOAuthService`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as http from 'http';
import { OAuthRedirectHandler } from '../../../../../../src/electron/oauth/OAuthRedirectHandler';
import { GmailOAuthService } from '../../../../../../src/plugins/gmail/services/oauth/GmailOAuthService';
import type { GmailConsentGate } from '../../../../../../src/plugins/gmail/services/gmailConsentGate';
import type { EntityService } from '../../../../../../src/services/kg/EntityService.types';
import type { SettingsService } from '../../../../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../../../../src/plugins/core/types';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../../../src/services/kg/privacy/consentInterlock';
import { withGoogleClientIdEnv } from '../../../../../helpers/withGoogleClientIdEnv';
import { LOOPBACK_SERVER_TIMEOUT_MS } from '../../../../../../src/shared/oauthLoopback';
import {
  GMAIL_OAUTH_REPLACED_CODE,
  GMAIL_OAUTH_REPLACED_ERROR,
  GMAIL_OAUTH_TIMEOUT_CODE,
  GMAIL_OAUTH_TIMEOUT_ERROR,
} from '../../../../../../src/shared/ipcChannelAllowlist';

vi.mock('electron', () => ({
  app: {
    on: vi.fn(),
    setAsDefaultProtocolClient: vi.fn(),
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    quit: vi.fn(),
  },
  protocol: { registerSchemesAsPrivileged: vi.fn() },
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const INTEGRATION_ID = 'integration-loopback-page';

/** GET with `Connection: close` so keep-alive cannot outlive the server. */
function httpGet(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.get(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        headers: { Connection: 'close' },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => {
          body += chunk.toString();
        });
        res.on('end', () => resolve({ status: res.statusCode || 0, body }));
      }
    );
    req.on('error', reject);
  });
}

interface Harness {
  service: GmailOAuthService;
  entity: { id: string; properties: Record<string, unknown> };
  settings: Map<string, unknown>;
  failed: ReturnType<typeof vi.fn>;
  completed: ReturnType<typeof vi.fn>;
}

function buildHarness(consentGate: GmailConsentGate): Harness {
  const keychain = new Map<string, string>();
  const settings = new Map<string, unknown>();
  // First-time connect: the Integration exists but was never connected.
  const entity = {
    id: INTEGRATION_ID,
    properties: { provider: 'gmail', status: 'pending' } as Record<
      string,
      unknown
    >,
  };

  const entityService = {
    queryEntities: vi.fn(async () => ({
      success: true,
      data: { entities: [{ id: entity.id, properties: entity.properties }] },
    })),
    getEntity: vi.fn(async () => ({
      success: true,
      data: { id: entity.id, properties: { ...entity.properties } },
    })),
    updateEntity: vi.fn(async (_id: string, patch: Record<string, unknown>) => {
      entity.properties = { ...entity.properties, ...patch };
      return { success: true };
    }),
    createEntity: vi.fn(async () => ({
      success: true,
      data: { id: 'consent-1', properties: {} },
    })),
  } as unknown as EntityService;

  const settingsService = {
    getSetting: vi.fn(async (key: string) =>
      settings.has(key)
        ? { success: true, data: settings.get(key) }
        : { success: false }
    ),
    setSetting: vi.fn(async (entry: { key: string; value: unknown }) => {
      settings.set(entry.key, entry.value);
      return { success: true };
    }),
    deleteSetting: vi.fn(async (key: string) => {
      settings.delete(key);
      return { success: true };
    }),
  } as unknown as SettingsService;

  const secureStorage: SecureStorage = {
    getPassword: vi.fn(
      async (service: string, account: string) =>
        keychain.get(`${service}:${account}`) ?? null
    ),
    setPassword: vi.fn(
      async (service: string, account: string, password: string) => {
        keychain.set(`${service}:${account}`, password);
      }
    ),
    deletePassword: vi.fn(async (service: string, account: string) => {
      keychain.delete(`${service}:${account}`);
      return true;
    }),
  };

  const service = new GmailOAuthService(
    entityService,
    settingsService,
    secureStorage,
    consentGate
  );
  const failed = vi.fn();
  const completed = vi.fn();
  service.onOAuthFailed(failed);
  service.onOAuthCompleted(completed);
  return { service, entity, settings, failed, completed };
}

function routeGoogleFetch(tokenOk: boolean): void {
  (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(
    async (url: string) => {
      const href = String(url);
      if (href.includes('/token')) {
        if (!tokenOk) {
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
        return {
          ok: true,
          json: async () => ({ email: 'user@gmail.com', id: 'g-1' }),
        };
      }
      return { ok: false, text: async () => 'unexpected' };
    }
  );
}

/** Start an attempt; returns its state and the live loopback callback URL. */
async function startAttempt(
  h: Harness
): Promise<{ state: string; callbackUrl: string }> {
  const start = await h.service.startOAuthFlow({
    client_id: 'cid',
    client_secret: 'secret',
  });
  if (!start.success || !start.data) {
    throw new Error(start.error || 'startOAuthFlow failed');
  }
  const callbackUrl =
    OAuthRedirectHandler.getInstance().getCurrentLoopbackRedirectUri();
  if (!callbackUrl) throw new Error('loopback server is not running');
  return { state: start.data.state, callbackUrl };
}

const granted: GmailConsentGate = async () => null;

describe('Gmail loopback OAuth — page served to the browser (DW-201)', () => {
  withGoogleClientIdEnv();

  beforeEach(() => {
    vi.clearAllMocks();
    // Only the host's own setTimeouts (auto-stop, post-success stop) are
    // faked, so one test's pending stop cannot kill the next test's server.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    global.fetch = vi.fn();
  });

  afterEach(() => {
    OAuthRedirectHandler.getInstance().cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('provider denied → 500 "Authorization Failed", Integration error, server released', async () => {
    const h = buildHarness(granted);
    const { state, callbackUrl } = await startAttempt(h);

    const res = await httpGet(
      `${callbackUrl}?error=access_denied&state=${state}`
    );

    expect(res.status).toBe(500);
    expect(res.body).toContain('Authorization Failed');
    expect(h.entity.properties.status).toBe('error');
    expect(h.settings.has(`oauth_state_${state}`)).toBe(false);
    expect(
      OAuthRedirectHandler.getInstance().getCurrentLoopbackRedirectUri()
    ).toBeNull();
    expect(h.failed).toHaveBeenCalledWith({
      integration_id: INTEGRATION_ID,
      oauth_state: state,
      error: 'Gmail authorization was not completed (access_denied)',
    });
    expect(h.completed).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [CONSENT_REQUIRED_CODE, 'Consent for Gmail is missing'],
    [CONSENT_UNAVAILABLE_CODE, 'Consent could not be read'],
  ] as const)(
    'consent refused at callback (%s) → 500 with the gate code, no fetch',
    async (code, error) => {
      const h = buildHarness(async () => ({ error, code }));
      const { state, callbackUrl } = await startAttempt(h);

      const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);

      expect(res.status).toBe(500);
      expect(res.body).toContain('Authorization Failed');
      expect(global.fetch).not.toHaveBeenCalled();
      expect(h.entity.properties.status).toBe('error');
      expect(h.failed).toHaveBeenCalledWith({
        integration_id: INTEGRATION_ID,
        oauth_state: state,
        error,
        code,
      });
    }
  );

  it('invalid or expired state → 500 with the state error', async () => {
    const h = buildHarness(granted);
    const { state, callbackUrl } = await startAttempt(h);
    h.settings.delete(`oauth_state_${state}`);

    const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);

    expect(res.status).toBe(500);
    expect(res.body).toContain('Authorization Failed');
    expect(h.failed).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Invalid or expired OAuth state' })
    );
  });

  it('token exchange error → 500 with the exchange error', async () => {
    const h = buildHarness(granted);
    routeGoogleFetch(false);
    const { state, callbackUrl } = await startAttempt(h);

    const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);

    expect(res.status).toBe(500);
    expect(res.body).toContain('Authorization Failed');
    expect(h.entity.properties.status).toBe('error');
    expect(h.failed).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Token exchange failed' })
    );
  });

  it('success → 200 "Authorization Successful" and a completion, no failure', async () => {
    const h = buildHarness(granted);
    routeGoogleFetch(true);
    const { state, callbackUrl } = await startAttempt(h);

    const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);

    expect(res.status).toBe(200);
    expect(res.body).toContain('Authorization Successful');
    expect(h.entity.properties.status).toBe('connected');
    expect(h.completed).toHaveBeenCalledWith({
      integration_id: INTEGRATION_ID,
      email: 'user@gmail.com',
      oauth_state: state,
    });
    expect(h.failed).not.toHaveBeenCalled();
  });

  it('duplicate GET during a successful exchange → 400 invalid state; the first still gets 200 and one completion', async () => {
    const h = buildHarness(granted);
    routeGoogleFetch(true);
    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    const route = fetchMock.getMockImplementation() as (
      url: string
    ) => Promise<unknown>;
    let tokenRequested!: () => void;
    const tokenSeen = new Promise<void>((resolve) => {
      tokenRequested = resolve;
    });
    let releaseToken!: () => void;
    const tokenHeld = new Promise<void>((resolve) => {
      releaseToken = resolve;
    });
    // Hold only the first exchange: a re-entered duplicate would run its own
    // exchange to completion and answer 200, not hang the test.
    let tokenCalls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/token') && tokenCalls++ === 0) {
        tokenRequested();
        await tokenHeld;
      }
      return route(url);
    });
    const { state, callbackUrl } = await startAttempt(h);
    const url = `${callbackUrl}?code=auth-code&state=${state}`;

    const first = httpGet(url);
    await tokenSeen;
    const duplicate = await httpGet(url);
    releaseToken();
    const original = await first;

    expect(duplicate.status).toBe(400);
    expect(duplicate.body).toContain('Invalid or expired OAuth state');
    expect(original.status).toBe(200);
    expect(original.body).toContain('Authorization Successful');
    expect(h.entity.properties.status).toBe('connected');
    expect(h.completed).toHaveBeenCalledTimes(1);
    expect(h.failed).not.toHaveBeenCalled();
    expect(tokenCalls).toBe(1);
  });

  // ──────────────────────────────────────────────────────────────────────
  // DW-277 — the user closes the Google tab: no callback ever arrives. The
  // host auto-stops its server; the attempt must end too.
  // ──────────────────────────────────────────────────────────────────────
  describe('no callback before the loopback window closes (DW-277)', () => {
    async function closeTheWindow(): Promise<void> {
      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
    }

    it('tab closed → Integration error, attempt released, one timeout failure', async () => {
      const h = buildHarness(granted);
      const { state } = await startAttempt(h);
      expect(h.entity.properties.status).toBe('pending');

      await closeTheWindow();
      await vi.waitFor(() => expect(h.failed).toHaveBeenCalled());

      expect(h.entity.properties.status).toBe('error');
      expect(h.settings.has(`oauth_state_${state}`)).toBe(false);
      expect(
        OAuthRedirectHandler.getInstance().getCurrentLoopbackRedirectUri()
      ).toBeNull();
      expect(h.failed).toHaveBeenCalledTimes(1);
      expect(h.failed).toHaveBeenCalledWith({
        integration_id: INTEGRATION_ID,
        oauth_state: state,
        error: GMAIL_OAUTH_TIMEOUT_ERROR,
        code: GMAIL_OAUTH_TIMEOUT_CODE,
      });
      expect(h.completed).not.toHaveBeenCalled();

      // Emitted once: nothing else fires later.
      await closeTheWindow();
      expect(h.failed).toHaveBeenCalledTimes(1);
    });

    it('reconnect tab closed → Integration back to connected', async () => {
      const h = buildHarness(granted);
      h.entity.properties = { ...h.entity.properties, status: 'connected' };
      await startAttempt(h);
      expect(h.entity.properties.status).toBe('pending');

      await closeTheWindow();
      await vi.waitFor(() => expect(h.failed).toHaveBeenCalledTimes(1));

      expect(h.entity.properties.status).toBe('connected');
    });

    it('callback just in time → normal success; the timeout never fires', async () => {
      const h = buildHarness(granted);
      routeGoogleFetch(true);
      const { state, callbackUrl } = await startAttempt(h);
      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS - 1000);

      const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);
      expect(res.status).toBe(200);
      await closeTheWindow();

      expect(h.entity.properties.status).toBe('connected');
      expect(h.completed).toHaveBeenCalledTimes(1);
      expect(h.failed).not.toHaveBeenCalled();
    });

    it('Disconnect during the window → no timeout failure, disconnected stands', async () => {
      const h = buildHarness(granted);
      await startAttempt(h);

      await h.service.disconnect(INTEGRATION_ID);
      await closeTheWindow();

      expect(h.failed).not.toHaveBeenCalled();
      expect(h.entity.properties.status).toBe('disconnected');
    });

    it('a newer attempt replaces the first → only the newer one can time out', async () => {
      const h = buildHarness(granted);
      const first = await startAttempt(h);
      // The first server is gone (here: stopped early), so a new Connect
      // gets the slot and replaces the first attempt.
      OAuthRedirectHandler.getInstance().stopLoopbackServer();
      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
      const second = await startAttempt(h);

      // DW-310 — the replaced attempt ends quietly, once, with its own code.
      expect(h.failed).toHaveBeenCalledTimes(1);
      expect(h.failed).toHaveBeenCalledWith({
        integration_id: h.entity.id,
        oauth_state: first.state,
        error: GMAIL_OAUTH_REPLACED_ERROR,
        code: GMAIL_OAUTH_REPLACED_CODE,
      });

      // The first attempt's mark passes: no timeout fires for it.
      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
      expect(h.failed).toHaveBeenCalledTimes(1);
      expect(h.settings.has(`oauth_state_${first.state}`)).toBe(false);
      expect(h.entity.properties.status).toBe('pending');

      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS / 2);
      await vi.waitFor(() => expect(h.failed).toHaveBeenCalledTimes(2));
      expect(h.failed).toHaveBeenLastCalledWith(
        expect.objectContaining({
          oauth_state: second.state,
          code: GMAIL_OAUTH_TIMEOUT_CODE,
        })
      );
      expect(h.entity.properties.status).toBe('error');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DW-278 — a second Connect while the first still holds the loopback slot
  // fails on its own and leaves the first attempt able to complete.
  // ──────────────────────────────────────────────────────────────────────
  it('busy slot → second start fails, entity and first attempt untouched, first still completes', async () => {
    const h = buildHarness(granted);
    routeGoogleFetch(true);
    const { state, callbackUrl } = await startAttempt(h);
    const entityBefore = { ...h.entity.properties };

    const second = await h.service.startOAuthFlow({
      client_id: 'cid',
      client_secret: 'secret',
    });

    expect(second.success).toBe(false);
    expect(h.entity.properties).toEqual(entityBefore);
    expect(h.settings.has(`oauth_state_${state}`)).toBe(true);
    expect(
      OAuthRedirectHandler.getInstance().getCurrentLoopbackRedirectUri()
    ).toBe(callbackUrl);

    const res = await httpGet(`${callbackUrl}?code=auth-code&state=${state}`);
    expect(res.status).toBe(200);
    expect(h.entity.properties.status).toBe('connected');
    expect(h.completed).toHaveBeenCalledTimes(1);
    expect(h.failed).not.toHaveBeenCalled();
  });
});
