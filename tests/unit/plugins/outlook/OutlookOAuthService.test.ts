// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookOAuthService — Story 54.1, every row of the spec's I/O matrix.
 *
 * All host capabilities are in-memory fakes of the PluginContext surface
 * (`oauth`, `electron`, `secureStorage`, `secureConfig`, `entityService`)
 * plus a scripted activation-consent gate; `fetch` is stubbed by URL. No
 * Electron, no keychain, no network.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { OutlookOAuthService } from '../../../../src/plugins/outlook/services/oauth/OutlookOAuthService';
import { OUTLOOK_OAUTH_STATE_TTL_MS } from '../../../../src/plugins/outlook/services/oauth/OutlookOAuthStateStore';
import {
  LOOPBACK_BUSY_MESSAGE as LOOPBACK_BUSY,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../src/shared/oauthLoopback';
import {
  OUTLOOK_INVALID_CLIENT_ID_ERROR,
  OUTLOOK_INVALID_TENANT_ERROR,
  OUTLOOK_NOT_CONFIGURED_ERROR,
  OUTLOOK_REGISTRATION_WHILE_CONNECTED_ERROR,
} from '../../../../src/plugins/outlook/services/oauth/outlookOAuthHelpers';
import { OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE } from '../../../../src/plugins/outlook/services/oauth/OutlookAppRegistrationStore';
import { OutlookLoopbackSlot } from '../../../../src/plugins/outlook/services/oauth/OutlookLoopbackSlot';
import type { ActivationConsentRefusal } from '../../../../src/plugins/core/activationConsent';

const KEYCHAIN_SERVICE = 'personalflow-outlook-oauth';
const REDIRECT_URI = 'http://127.0.0.1:50123/callback';
const TOKEN_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
const ME_URL_PREFIX = 'https://graph.microsoft.com/v1.0/me';

type CallbackHandler = (data: {
  code: string;
  state: string;
  error?: string;
  error_description?: string;
}) => Promise<void>;

interface FakeEntity {
  id: string;
  type: string;
  properties: Record<string, unknown>;
}

interface HarnessOptions {
  clientId?: string;
  tenant?: string;
  /** What the activation-consent gate answers (default: allowed). */
  consentRefusal?: ActivationConsentRefusal | null;
}

const BUSY_MESSAGE =
  'Another sign-in is already in progress. Finish it in your browser, or wait a few minutes and try again.';

function buildHarness(options: HarnessOptions = {}) {
  const clientId = 'clientId' in options ? options.clientId : 'client-123';
  const keychain = new Map<string, string>();
  const entities = new Map<string, FakeEntity>();
  const callbacks = new Map<string, CallbackHandler>();
  let nextId = 1;

  const secureStorage = {
    getPassword: vi.fn(
      async (service: string, account: string) =>
        keychain.get(`${service}:${account}`) ?? null
    ),
    setPassword: vi.fn(
      async (service: string, account: string, password: string) => {
        keychain.set(`${service}:${account}`, password);
      }
    ),
    deletePassword: vi.fn(async (service: string, account: string) =>
      keychain.delete(`${service}:${account}`)
    ),
  };

  const entityService = {
    queryEntities: vi.fn(
      async (filter: { properties: Record<string, unknown> }) => ({
        success: true,
        data: {
          entities: [...entities.values()].filter(
            (e) => e.properties.provider === filter.properties.provider
          ),
        },
      })
    ),
    createEntity: vi.fn(
      async (type: string, properties: Record<string, unknown>) => {
        const entity = {
          id: `int-${nextId++}`,
          type,
          properties: { ...properties },
        };
        entities.set(entity.id, entity);
        return { success: true, data: entity };
      }
    ),
    updateEntity: vi.fn(
      async (id: string, properties: Record<string, unknown>) => {
        const entity = entities.get(id);
        if (!entity) return { success: false, error: 'not found' };
        entity.properties = { ...entity.properties, ...properties };
        return { success: true, data: entity };
      }
    ),
  };

  const oauth = {
    startLoopbackServer: vi.fn().mockResolvedValue(REDIRECT_URI),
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
    onWindowFocus: vi.fn(() => () => {}),
  };

  const secureConfig = {
    getOAuthCredential: vi.fn(async (provider: string, key: string) => {
      if (provider !== 'microsoft') return undefined;
      if (key === 'client_id') return clientId;
      if (key === 'tenant') return options.tenant;
      return undefined;
    }),
  };

  const consentGate = vi.fn(async () => options.consentRefusal ?? null);

  const service = new OutlookOAuthService({
    entityService,
    secureStorage,
    secureConfig,
    oauth,
    electron,
    consentGate,
  } as never);

  return {
    service,
    keychain,
    entities,
    callbacks,
    secureStorage,
    entityService,
    oauth,
    electron,
    secureConfig,
    consentGate,
  };
}

type Harness = ReturnType<typeof buildHarness>;

interface FetchRoutes {
  token?: { status: number; body: unknown };
  me?: { status: number; body: unknown };
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

const DEFAULT_TOKEN_BODY = {
  access_token: 'at-1',
  refresh_token: 'rt-1',
  expires_in: 3600,
  scope: 'Contacts.Read User.Read',
  token_type: 'Bearer',
  id_token: 'should-not-be-stored',
};
const DEFAULT_ME_BODY = {
  id: 'ms-user-1',
  displayName: 'Ada Lovelace',
  mail: 'ada@contoso.com',
  userPrincipalName: 'ada@contoso.com',
};

function routeFetch(routes: FetchRoutes = {}): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes('/oauth2/v2.0/token')) {
      const r = routes.token ?? { status: 200, body: DEFAULT_TOKEN_BODY };
      return jsonResponse(r.status, r.body);
    }
    if (url.startsWith(ME_URL_PREFIX)) {
      const r = routes.me ?? { status: 200, body: DEFAULT_ME_BODY };
      return jsonResponse(r.status, r.body);
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

function tokenCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([url]) =>
    String(url).includes('/oauth2/v2.0/token')
  );
}

function storedBlob(h: Harness, integrationId: string) {
  const raw = h.keychain.get(`${KEYCHAIN_SERVICE}:${integrationId}`);
  return raw ? JSON.parse(raw) : null;
}

async function startFlow(h: Harness) {
  const result = await h.service.startOAuthFlow();
  expect(result.success).toBe(true);
  return result.data!;
}

const originalFetch = global.fetch;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.useRealTimers();
});

describe('Connect — happy path', () => {
  it('returns as soon as the browser opens, then the callback connects the account', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);

    const start = await startFlow(h);

    // Returned before any callback — the entity is still pending.
    expect(start.integration_id).toBe('int-1');
    expect(h.electron.openExternalUrl).toHaveBeenCalledWith(start.auth_url);
    expect(h.entities.get('int-1')?.properties).toMatchObject({
      provider: 'outlook',
      integration_type: 'outlook',
      status: 'pending',
      tenant: 'common',
      scopes: [
        'Contacts.Read',
        'offline_access',
        'openid',
        'profile',
        'User.Read',
      ],
    });
    expect(h.oauth.startLoopbackServer).toHaveBeenCalledWith({
      port: 0,
      host: '127.0.0.1',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(completed).not.toHaveBeenCalled();

    const authUrl = new URL(start.auth_url);
    expect(authUrl.searchParams.get('state')).toBe(start.state);
    expect(authUrl.searchParams.get('redirect_uri')).toBe(REDIRECT_URI);

    // Loopback callback lands.
    await h.callbacks.get(start.state)!({
      code: 'auth-code',
      state: start.state,
    });

    // PKCE exchange with the verifier matching the challenge — no secret.
    const [[tokenUrl, init]] = tokenCalls(fetchMock);
    expect(tokenUrl).toBe(TOKEN_URL);
    const body = new URLSearchParams(String((init as RequestInit).body));
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('auth-code');
    expect(body.get('client_id')).toBe('client-123');
    expect(body.get('redirect_uri')).toBe(REDIRECT_URI);
    expect(body.has('client_secret')).toBe(false);
    const verifier = body.get('code_verifier')!;
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
      authUrl.searchParams.get('code_challenge')
    );

    // Keychain blob: exactly the four fields, keyed by integration id.
    const blob = storedBlob(h, 'int-1');
    expect(Object.keys(blob).sort()).toEqual(
      ['access_token', 'expires_at', 'refresh_token', 'scope'].sort()
    );
    expect(blob).toMatchObject({ access_token: 'at-1', refresh_token: 'rt-1' });

    // Entity: connected, metadata only.
    const props = h.entities.get('int-1')!.properties;
    expect(props).toMatchObject({
      status: 'connected',
      user_email: 'ada@contoso.com',
      user_id: 'ms-user-1',
      user_name: 'Ada Lovelace',
    });
    expect(typeof props.authorized_at).toBe('string');
    const serialized = JSON.stringify(props);
    for (const secret of [
      'at-1',
      'rt-1',
      'access_token',
      'refresh_token',
      'should-not-be-stored',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    expect(completed).toHaveBeenCalledWith({
      integration_id: 'int-1',
      email: 'ada@contoso.com',
      oauth_state: start.state,
    });
    // The host unregisters + stops after a successful callback, not us.
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('reuses the existing Outlook entity on reconnect', async () => {
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    const second = await startFlow(h);
    expect(second.integration_id).toBe('int-1');
    expect(h.entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(h.entities.get('int-1')?.properties.status).toBe('pending');
  });

  it('builds the URL for the configured tenant and falls back to common when unsafe', async () => {
    routeFetch();
    const org = buildHarness({ tenant: 'organizations' });
    const orgStart = await startFlow(org);
    expect(orgStart.auth_url).toMatch(
      /^https:\/\/login\.microsoftonline\.com\/organizations\/oauth2\/v2\.0\/authorize\?/
    );

    const bad = buildHarness({ tenant: 'evil/../x' });
    const badStart = await startFlow(bad);
    expect(badStart.auth_url).toMatch(
      /^https:\/\/login\.microsoftonline\.com\/common\/oauth2\/v2\.0\/authorize\?/
    );
  });

  it('isolates listener failures and supports unsubscribe', async () => {
    routeFetch();
    const h = buildHarness();
    const throwing = vi.fn(() => {
      throw new Error('boom');
    });
    const later = vi.fn();
    const removed = vi.fn();
    h.service.onOAuthCompleted(throwing);
    h.service.onOAuthCompleted(later);
    const unsubscribe = h.service.onOAuthCompleted(removed);
    unsubscribe();

    const start = await startFlow(h);
    await h.callbacks.get(start.state)!({ code: 'c', state: start.state });

    expect(throwing).toHaveBeenCalled();
    expect(later).toHaveBeenCalled();
    expect(removed).not.toHaveBeenCalled();
  });
});

describe('Client id unset', () => {
  it.each([undefined, '', '   '])(
    'fails fast for %p: no entity, no loopback, no browser',
    async (clientId) => {
      const h = buildHarness({ clientId });
      const result = await h.service.startOAuthFlow();
      expect(result).toEqual({
        success: false,
        error: OUTLOOK_NOT_CONFIGURED_ERROR,
      });
      expect(h.entityService.queryEntities).not.toHaveBeenCalled();
      expect(h.entityService.createEntity).not.toHaveBeenCalled();
      expect(h.oauth.startLoopbackServer).not.toHaveBeenCalled();
      expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
      expect(h.electron.openExternalUrl).not.toHaveBeenCalled();
    }
  );
});

describe('User denies or closes the browser', () => {
  it('on access_denied: no tokens, entity error, callback unregistered, loopback stopped', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    const start = await startFlow(h);

    await expect(
      h.callbacks.get(start.state)!({
        code: '',
        state: start.state,
        error: 'access_denied',
        error_description: 'The user declined',
      })
    ).rejects.toThrow(/access_denied/);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(completed).not.toHaveBeenCalled();

    // The attempt is spent — a replayed callback cannot complete it.
    const replay = await h.service.handleCallback('late-code', start.state);
    expect(replay.success).toBe(false);
  });

  it('treats a callback with no code as not granted', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    await expect(
      h.callbacks.get(start.state)!({ code: '', state: start.state })
    ).rejects.toThrow(/missing_code/);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
  });

  it('when no callback ever arrives: entity stays pending and the callback is unregistered at TTL', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);

    vi.advanceTimersByTime(OUTLOOK_OAUTH_STATE_TTL_MS - 1);
    expect(h.oauth.unregisterCallback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.callbacks.has(start.state)).toBe(false);
    expect(h.entities.get('int-1')?.properties.status).toBe('pending');
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    // The host's own 5-min auto-stop owns the server; we never stop it here.
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });
});

describe('Token exchange or /me fails', () => {
  it('non-2xx /token: no tokens, entity error, no completion event', async () => {
    routeFetch({ token: { status: 400, body: { error: 'invalid_grant' } } });
    const h = buildHarness();
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    const start = await startFlow(h);

    await expect(
      h.callbacks.get(start.state)!({ code: 'c', state: start.state })
    ).rejects.toThrow('Token exchange failed');

    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(h.keychain.size).toBe(0);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
    expect(completed).not.toHaveBeenCalled();
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalled();
  });

  it('non-2xx /me: no tokens are ever stored, entity error', async () => {
    routeFetch({ me: { status: 500, body: {} } });
    const h = buildHarness();
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    const start = await startFlow(h);

    await expect(
      h.callbacks.get(start.state)!({ code: 'c', state: start.state })
    ).rejects.toThrow(/500/);

    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(h.keychain.size).toBe(0);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
    expect(completed).not.toHaveBeenCalled();
  });

  it('a failed "connected" write also drops the tokens, marks error and never reports connected', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    const realUpdate = h.entityService.updateEntity.getMockImplementation()!;
    h.entityService.updateEntity.mockImplementation(
      async (id: string, props: Record<string, unknown>) =>
        props.status === 'connected'
          ? { success: false, error: 'db locked' }
          : realUpdate(id, props)
    );

    const result = await h.service.handleCallback('c', start.state);

    expect(result).toEqual({ success: false, error: 'db locked' });
    expect(h.keychain.size).toBe(0);
    // The markError write really happens (not swallowed by the mock).
    expect(h.entityService.updateEntity).toHaveBeenLastCalledWith('int-1', {
      status: 'error',
    });
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
  });

  it('survives a failing error write during cleanup', async () => {
    routeFetch({ me: { status: 503, body: {} } });
    const h = buildHarness();
    const start = await startFlow(h);
    h.entityService.updateEntity.mockResolvedValue({
      success: false,
      error: 'nope',
    });

    const result = await h.service.handleCallback('c', start.state);
    expect(result.success).toBe(false);
  });

  /** Tokens are stored, then the `connected` write fails and the keychain delete rejects. */
  function failConnectedWriteAndKeychainDelete(h: Harness): void {
    const realUpdate = h.entityService.updateEntity.getMockImplementation()!;
    h.entityService.updateEntity.mockImplementation(
      async (id: string, props: Record<string, unknown>) =>
        props.status === 'connected'
          ? { success: false, error: 'db locked' }
          : realUpdate(id, props)
    );
    h.secureStorage.deletePassword.mockRejectedValueOnce(new Error('locked'));
  }

  it('survives a failing keychain delete during cleanup and still marks error', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    failConnectedWriteAndKeychainDelete(h);

    const result = await h.service.handleCallback('c', start.state);

    expect(result).toEqual({ success: false, error: 'db locked' });
    // The rollback really reached the (failing) keychain delete.
    expect(h.secureStorage.deletePassword).toHaveBeenCalledWith(
      KEYCHAIN_SERVICE,
      'int-1'
    );
    expect(h.entityService.updateEntity).toHaveBeenLastCalledWith('int-1', {
      status: 'error',
    });
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
  });

  it('a failing keychain delete still releases the loopback callback and server', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    failConnectedWriteAndKeychainDelete(h);

    await expect(
      h.callbacks.get(start.state)!({ code: 'c', state: start.state })
    ).rejects.toThrow('db locked');

    expect(h.secureStorage.deletePassword).toHaveBeenCalled();
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
  });

  it('rejects an unknown or expired state without touching anything', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const result = await h.service.handleCallback('code', 'never-issued');
    expect(result).toEqual({
      success: false,
      error: 'Invalid or expired OAuth state',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.entityService.updateEntity).not.toHaveBeenCalled();
  });

  it('fails the callback when the client id disappeared mid-flow', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    h.secureConfig.getOAuthCredential.mockResolvedValue(undefined);
    const result = await h.service.handleCallback('c', start.state);
    expect(result.success).toBe(false);
    expect(result.error).toBe(OUTLOOK_NOT_CONFIGURED_ERROR);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
  });
});

async function connectAccount(h: Harness): Promise<string> {
  const start = await startFlow(h);
  await h.callbacks.get(start.state)!({
    code: 'first-code',
    state: start.state,
  });
  expect(h.entities.get(start.integration_id)?.properties.status).toBe(
    'connected'
  );
  return start.integration_id;
}

const SECOND_GRANT = {
  status: 200,
  body: { ...DEFAULT_TOKEN_BODY, access_token: 'at-2', refresh_token: 'rt-2' },
};

describe('Reconnect of an already-connected account', () => {
  it('keeps the account connected while the new sign-in is in progress', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);

    await startFlow(h);

    expect(h.entities.get(id)?.properties.status).toBe('connected');
  });

  it('a denied reconnect leaves the working connection and its tokens untouched', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const before = storedBlob(h, id);
    const start = await startFlow(h);

    await expect(
      h.callbacks.get(start.state)!({
        code: '',
        state: start.state,
        error: 'access_denied',
      })
    ).rejects.toThrow(/access_denied/);

    expect(h.entities.get(id)?.properties.status).toBe('connected');
    expect(storedBlob(h, id)).toEqual(before);
  });

  it('a /me failure during reconnect keeps the previous tokens', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const before = storedBlob(h, id);
    routeFetch({ token: SECOND_GRANT, me: { status: 500, body: {} } });
    const start = await startFlow(h);

    await expect(
      h.callbacks.get(start.state)!({ code: 'c2', state: start.state })
    ).rejects.toThrow(/500/);

    expect(storedBlob(h, id)).toEqual(before);
    expect(storedBlob(h, id).access_token).toBe('at-1');
    expect(h.entities.get(id)?.properties.status).toBe('connected');
  });

  it('a consent refusal at callback keeps the connection, gated rather than erased', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const before = storedBlob(h, id);
    fetchMock.mockClear();
    const start = await startFlow(h);
    h.consentGate.mockResolvedValueOnce({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });

    const result = await h.service.handleCallback('c2', start.state);

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.entities.get(id)?.properties.status).toBe('connected');
    expect(storedBlob(h, id)).toEqual(before);
  });

  it('a successful reconnect replaces the tokens and stays connected', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    routeFetch({ token: SECOND_GRANT });
    const start = await startFlow(h);

    await h.callbacks.get(start.state)!({ code: 'c2', state: start.state });

    expect(h.entities.get(id)?.properties.status).toBe('connected');
    expect(storedBlob(h, id).access_token).toBe('at-2');
  });

  it('a failed connected write during reconnect restores the previous grant', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const before = storedBlob(h, id);
    routeFetch({ token: SECOND_GRANT });
    const start = await startFlow(h);
    const realUpdate = h.entityService.updateEntity.getMockImplementation()!;
    h.entityService.updateEntity.mockImplementation(
      async (entityId: string, props: Record<string, unknown>) =>
        props.status === 'connected'
          ? { success: false, error: 'db locked' }
          : realUpdate(entityId, props)
    );

    const result = await h.service.handleCallback('c2', start.state);

    expect(result).toEqual({ success: false, error: 'db locked' });
    expect(storedBlob(h, id)).toEqual(before);
    expect(storedBlob(h, id).access_token).toBe('at-1');
    expect(h.entities.get(id)?.properties.status).toBe('connected');
  });
});

describe('Loopback busy', () => {
  it('returns an error, stores nothing and does NOT stop the other flow’s server', async () => {
    const h = buildHarness();
    h.oauth.startLoopbackServer.mockRejectedValueOnce(new Error(LOOPBACK_BUSY));

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: BUSY_MESSAGE });
    expect(h.oauth.startLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
    expect(h.oauth.registerCallback).not.toHaveBeenCalled();
    expect(h.callbacks.size).toBe(0);
    expect(h.entityService.createEntity).not.toHaveBeenCalled();
    expect(h.entityService.updateEntity).not.toHaveBeenCalled();
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(h.electron.openExternalUrl).not.toHaveBeenCalled();
  });
});

describe('Retry after a closed browser tab', () => {
  it('abandons our own stale attempt, stops the server it started, and starts fresh', async () => {
    routeFetch();
    const h = buildHarness();
    const first = await startFlow(h);
    // The tab was closed: the host still holds OUR server.
    h.oauth.startLoopbackServer
      .mockRejectedValueOnce(new Error(LOOPBACK_BUSY))
      .mockResolvedValueOnce(REDIRECT_URI);

    const second = await startFlow(h);

    expect(second.state).not.toBe(first.state);
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(first.state);
    expect(h.callbacks.has(first.state)).toBe(false);
    expect(h.callbacks.has(second.state)).toBe(true);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.oauth.startLoopbackServer).toHaveBeenCalledTimes(3);
    expect(h.electron.openExternalUrl).toHaveBeenCalledTimes(2);
    // The abandoned attempt can no longer complete.
    expect(await h.service.handleCallback('c', first.state)).toMatchObject({
      success: false,
    });
  });

  it('retries only once: a still-busy slot reports the busy message', async () => {
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    h.oauth.startLoopbackServer.mockRejectedValue(new Error(LOOPBACK_BUSY));

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: BUSY_MESSAGE });
    expect(h.oauth.startLoopbackServer).toHaveBeenCalledTimes(3);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
  });

  it('does not retry on a non-busy loopback failure', async () => {
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    h.oauth.startLoopbackServer.mockRejectedValueOnce(new Error('EADDRINUSE'));

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: 'EADDRINUSE' });
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('6 min after an abandoned attempt (past the host auto-stop) a busy slot is another flow’s: busy message, nothing stopped', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const first = await startFlow(h);
    // Attempt still live (10-min TTL), but the host stopped OUR server at
    // 5 min — whoever holds the slot now is someone else.
    vi.advanceTimersByTime(LOOPBACK_SERVER_TIMEOUT_MS + 60 * 1000);
    h.oauth.startLoopbackServer.mockRejectedValueOnce(new Error(LOOPBACK_BUSY));

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: BUSY_MESSAGE });
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
    expect(h.oauth.startLoopbackServer).toHaveBeenCalledTimes(2);
    expect(h.callbacks.has(first.state)).toBe(true);
  });

  it('after a laptop sleep (wall clock jumped, host timers did not) our own stale server is still ours to replace', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const first = await startFlow(h);
    // Sleep: `Date.now()` jumps 20 min, but the host's setTimeout auto-stop
    // runs on monotonic time, which did not advance — the server is alive.
    vi.setSystemTime(Date.now() + 20 * 60 * 1000);
    h.oauth.startLoopbackServer
      .mockRejectedValueOnce(new Error(LOOPBACK_BUSY))
      .mockResolvedValueOnce(REDIRECT_URI);

    const result = await h.service.startOAuthFlow();

    expect(result.success).toBe(true);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.callbacks.has(first.state)).toBe(false);
  });

  it('an expired own attempt does not count as holding the loopback', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    vi.advanceTimersByTime(OUTLOOK_OAUTH_STATE_TTL_MS);
    h.oauth.startLoopbackServer.mockRejectedValueOnce(new Error(LOOPBACK_BUSY));

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: BUSY_MESSAGE });
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });
});

describe('Loopback ownership after a successful attempt', () => {
  /**
   * Attempt A is abandoned in the browser (still within its 10-min TTL), the
   * host auto-stops its server at 5 min, attempt B starts a fresh server and
   * connects (the host stops that server 1 s later). Another flow (e.g.
   * Gmail) may now hold the slot: nothing Outlook does may stop it.
   */
  async function connectAfterAnAbandonedAttempt(h: Harness): Promise<string> {
    await startFlow(h);
    vi.advanceTimersByTime(6 * 60 * 1000);
    const b = await startFlow(h);
    await h.callbacks.get(b.state)!({ code: 'c', state: b.state });
    expect(h.entities.get('int-1')?.properties.status).toBe('connected');
    vi.advanceTimersByTime(2 * 60 * 1000);
    return b.integration_id;
  }

  it('a later Disconnect does not stop the loopback server', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const id = await connectAfterAnAbandonedAttempt(h);

    expect(await h.service.disconnect(id)).toEqual({ success: true });

    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('a later dispose does not stop the loopback server', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    await connectAfterAnAbandonedAttempt(h);

    h.service.dispose();

    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  // Defense in depth: with earlier attempts retired at start, no later live
  // attempt can observe a stale ownership stamp, so pin the hand-off itself.
  it('a successful callback hands the server back to the host (it stops it itself)', async () => {
    routeFetch();
    const h = buildHarness();
    const stoppedByHost = vi.spyOn(
      OutlookLoopbackSlot.prototype,
      'markStoppedByHost'
    );
    try {
      const denied = await startFlow(h);
      await expect(
        h.callbacks.get(denied.state)!({
          code: '',
          state: denied.state,
          error: 'access_denied',
        })
      ).rejects.toThrow();
      expect(stoppedByHost).not.toHaveBeenCalled();

      const granted = await startFlow(h);
      await h.callbacks.get(granted.state)!({
        code: 'c',
        state: granted.state,
      });

      expect(stoppedByHost).toHaveBeenCalledTimes(1);
      // Only the denied attempt's server was stopped by Outlook.
      expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    } finally {
      stoppedByHost.mockRestore();
    }
  });

  it('a successful start retires earlier attempts (their server is gone)', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const a = await startFlow(h);
    vi.advanceTimersByTime(6 * 60 * 1000);

    await startFlow(h);

    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(a.state);
    expect(h.callbacks.has(a.state)).toBe(false);
    expect(await h.service.handleCallback('late', a.state)).toEqual({
      success: false,
      error: 'Invalid or expired OAuth state',
    });
  });
});

describe('Activation consent', () => {
  it.each([
    {
      code: 'CONSENT_REQUIRED' as const,
      error: 'Consent for Outlook is missing or has been withdrawn',
    },
    {
      code: 'CONSENT_UNAVAILABLE' as const,
      error: 'Could not verify consent for Outlook',
    },
  ])(
    'startOAuthFlow refuses with $code before any entity write, loopback or browser',
    async (refusal) => {
      const fetchMock = routeFetch();
      const h = buildHarness({ consentRefusal: refusal });

      const result = await h.service.startOAuthFlow();

      expect(result).toEqual({
        success: false,
        code: refusal.code,
        error: refusal.error,
      });
      expect(h.consentGate).toHaveBeenCalledTimes(1);
      expect(h.secureConfig.getOAuthCredential).not.toHaveBeenCalled();
      expect(h.entityService.queryEntities).not.toHaveBeenCalled();
      expect(h.entityService.createEntity).not.toHaveBeenCalled();
      expect(h.entityService.updateEntity).not.toHaveBeenCalled();
      expect(h.oauth.startLoopbackServer).not.toHaveBeenCalled();
      expect(h.oauth.registerCallback).not.toHaveBeenCalled();
      expect(h.electron.openExternalUrl).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('getValidAccessToken refuses with the code and never refreshes', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness({
      consentRefusal: {
        code: 'CONSENT_REQUIRED',
        error: 'Consent for Outlook is missing or has been withdrawn',
      },
    });
    h.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({
        access_token: 'at-old',
        refresh_token: 'rt-1',
        expires_at: new Date(Date.now() - 1000),
      })
    );

    const result = await h.service.getValidAccessToken('int-1');

    expect(result).toEqual({
      success: false,
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.secureStorage.getPassword).not.toHaveBeenCalled();
  });

  it('consults the gate on every acquisition (nothing memoised)', async () => {
    routeFetch();
    const h = buildHarness();
    h.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({
        access_token: 'at-fresh',
        refresh_token: 'rt',
        expires_at: new Date(Date.now() + 3_600_000),
      })
    );
    await h.service.getValidAccessToken('int-1');
    h.consentGate.mockResolvedValueOnce({
      code: 'CONSENT_REQUIRED',
      error: 'revoked',
    });
    const refused = await h.service.getValidAccessToken('int-1');

    expect(refused).toMatchObject({ success: false, code: 'CONSENT_REQUIRED' });
    expect(h.consentGate).toHaveBeenCalledTimes(2);
  });
});

describe('Activation consent revoked while the browser tab is open', () => {
  it('refuses at callback time: no /token, no keychain write, no /me, entity error, no completion', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    const start = await startFlow(h);
    h.consentGate.mockResolvedValueOnce({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });

    const result = await h.service.handleCallback('c', start.state);

    expect(result).toEqual({
      success: false,
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(h.keychain.size).toBe(0);
    expect(h.entities.get('int-1')?.properties.status).toBe('error');
    expect(completed).not.toHaveBeenCalled();
  });

  it('the loopback callback throws (host failure page) and releases our server', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    h.consentGate.mockResolvedValueOnce({
      code: 'CONSENT_UNAVAILABLE',
      error: 'Could not verify consent for Outlook',
    });

    await expect(
      h.callbacks.get(start.state)!({ code: 'c', state: start.state })
    ).rejects.toThrow('Could not verify consent for Outlook');
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
  });
});

describe('isConfigured', () => {
  it('is true for a non-empty client id and false otherwise', async () => {
    expect(await buildHarness().service.isConfigured()).toBe(true);
    expect(await buildHarness({ clientId: '' }).service.isConfigured()).toBe(
      false
    );
    expect(await buildHarness({ clientId: '  ' }).service.isConfigured()).toBe(
      false
    );
  });

  it('is false (never throws) when the credential read fails', async () => {
    const h = buildHarness();
    h.secureConfig.getOAuthCredential.mockRejectedValueOnce(new Error('x'));
    expect(await h.service.isConfigured()).toBe(false);
  });
});

describe('App registration entered at connect time', () => {
  const USER_CLIENT_ID = '11111111-2222-3333-4444-555555555555';
  const REGISTRATION_KEY = `${OUTLOOK_APP_REGISTRATION_KEYCHAIN_SERVICE}:default`;

  function authUrl(h: Harness): URL {
    return new URL(h.electron.openExternalUrl.mock.calls[0][0] as string);
  }

  it('stores the normalized id in the keychain and makes an unconfigured build connectable', async () => {
    const h = buildHarness({ clientId: undefined });
    expect(await h.service.isConfigured()).toBe(false);

    const result = await h.service.setAppRegistration({
      client_id: `  ${USER_CLIENT_ID.toUpperCase()} `,
    });

    expect(result).toEqual({
      success: true,
      data: { client_id_source: 'user' },
    });
    expect(JSON.parse(h.keychain.get(REGISTRATION_KEY)!)).toEqual({
      client_id: USER_CLIENT_ID,
    });
    expect(await h.service.isConfigured()).toBe(true);
    expect(await h.service.getAppRegistration()).toEqual({
      client_id: USER_CLIENT_ID,
    });

    expect((await h.service.startOAuthFlow()).success).toBe(true);
    const url = authUrl(h);
    expect(url.searchParams.get('client_id')).toBe(USER_CLIENT_ID);
    expect(url.pathname).toContain('/common/');
  });

  it('prefers the entered id and tenant over the build-time values', async () => {
    const h = buildHarness({ clientId: 'build-client', tenant: 'consumers' });
    await h.service.setAppRegistration({
      client_id: USER_CLIENT_ID,
      tenant: ' contoso.onmicrosoft.com ',
    });

    await h.service.startOAuthFlow();

    const url = authUrl(h);
    expect(url.searchParams.get('client_id')).toBe(USER_CLIENT_ID);
    expect(url.pathname).toContain('/contoso.onmicrosoft.com/');
  });

  it('uses the default tenant, not the build tenant, when the entered registration has none', async () => {
    const h = buildHarness({ clientId: 'build-client', tenant: 'consumers' });
    await h.service.setAppRegistration({ client_id: USER_CLIENT_ID });

    await h.service.startOAuthFlow();

    expect(authUrl(h).pathname).toContain('/common/');
  });

  it('falls back to the build-time id when nothing was entered', async () => {
    const h = buildHarness({ clientId: 'build-client' });
    expect(await h.service.getAppRegistration()).toBeNull();
    await h.service.startOAuthFlow();
    expect(authUrl(h).searchParams.get('client_id')).toBe('build-client');
  });

  it('ignores an unreadable keychain blob and falls back to the build-time id', async () => {
    const h = buildHarness({ clientId: 'build-client' });
    h.keychain.set(REGISTRATION_KEY, '{not json');
    await h.service.startOAuthFlow();
    expect(authUrl(h).searchParams.get('client_id')).toBe('build-client');
  });

  it.each(['', 'client-123', '11111111-2222-3333-4444'])(
    'rejects the non-GUID id %p without storing anything',
    async (clientId) => {
      const h = buildHarness({ clientId: undefined });
      expect(
        await h.service.setAppRegistration({ client_id: clientId })
      ).toEqual({ success: false, error: OUTLOOK_INVALID_CLIENT_ID_ERROR });
      expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    }
  );

  it('rejects an unsafe tenant without storing anything', async () => {
    const h = buildHarness({ clientId: undefined });
    expect(
      await h.service.setAppRegistration({
        client_id: USER_CLIENT_ID,
        tenant: 'evil/../x',
      })
    ).toEqual({ success: false, error: OUTLOOK_INVALID_TENANT_ERROR });
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
  });

  it('refuses to change the registration while an account is connected', async () => {
    routeFetch();
    const h = buildHarness();
    await connectAccount(h);
    h.secureStorage.setPassword.mockClear();

    expect(
      await h.service.setAppRegistration({ client_id: USER_CLIENT_ID })
    ).toEqual({
      success: false,
      error: OUTLOOK_REGISTRATION_WHILE_CONNECTED_ERROR,
    });
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
  });

  it('reports a keychain write failure instead of throwing', async () => {
    const h = buildHarness({ clientId: undefined });
    h.secureStorage.setPassword.mockRejectedValueOnce(new Error('locked'));
    expect(
      await h.service.setAppRegistration({ client_id: USER_CLIENT_ID })
    ).toEqual({ success: false, error: 'locked' });
    expect(await h.service.isConfigured()).toBe(false);
  });
});

describe('Browser open fails', () => {
  it('returns an error, unregisters the callback, stops our loopback, entity not connected', async () => {
    const h = buildHarness();
    h.electron.openExternalUrl.mockRejectedValueOnce(new Error('no browser'));

    const result = await h.service.startOAuthFlow();

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/browser/);
    const [[state]] = h.oauth.registerCallback.mock.calls;
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(state);
    expect(h.callbacks.size).toBe(0);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.entities.get('int-1')?.properties.status).not.toBe('connected');
    expect(await h.service.handleCallback('c', state)).toMatchObject({
      success: false,
    });
  });

  it('stops our loopback when the entity cannot be recorded', async () => {
    const h = buildHarness();
    h.entityService.createEntity.mockResolvedValueOnce({
      success: false,
      error: 'disk full',
    } as never);
    const result = await h.service.startOAuthFlow();
    expect(result).toEqual({ success: false, error: 'disk full' });
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.oauth.registerCallback).not.toHaveBeenCalled();
    expect(h.electron.openExternalUrl).not.toHaveBeenCalled();
  });

  it('fails cleanly when an existing entity cannot be reset to pending', async () => {
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    h.entityService.updateEntity.mockResolvedValueOnce({
      success: false,
    } as never);
    const result = await h.service.startOAuthFlow();
    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to update Outlook integration');
  });
});

describe('Keychain blob gone', () => {
  it('hasStoredCredentials is false and reconcile flips the entity to disconnected', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    await h.callbacks.get(start.state)!({ code: 'c', state: start.state });
    h.keychain.clear();

    expect(await h.service.hasStoredCredentials('int-1')).toBe(false);
    await h.service.reconcileMissingCredentials('int-1');

    const props = h.entities.get('int-1')!.properties;
    expect(props.status).toBe('disconnected');
    expect(typeof props.disconnected_at).toBe('string');
  });

  it('getValidAccessToken reconciles through onCredentialsMissing', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    await h.callbacks.get(start.state)!({ code: 'c', state: start.state });
    h.keychain.clear();

    const result = await h.service.getValidAccessToken('int-1');

    expect(result.success).toBe(false);
    expect(h.entities.get('int-1')?.properties.status).toBe('disconnected');
  });

  it('reconcile never throws', async () => {
    const h = buildHarness();
    h.entityService.updateEntity.mockRejectedValueOnce(new Error('db gone'));
    await expect(
      h.service.reconcileMissingCredentials('int-x')
    ).resolves.toBeUndefined();
  });

  it('hasStoredCredentials / isAuthenticated return false when the keychain throws', async () => {
    const h = buildHarness();
    h.secureStorage.getPassword.mockRejectedValue(new Error('locked'));
    expect(await h.service.hasStoredCredentials('int-1')).toBe(false);
    expect(await h.service.isAuthenticated('int-1')).toBe(false);
  });
});

describe('isAuthenticated', () => {
  function seed(h: Harness, blob: Record<string, unknown>): void {
    h.keychain.set(`${KEYCHAIN_SERVICE}:int-1`, JSON.stringify(blob));
  }

  it('is true with a refresh token, or a fresh access token', async () => {
    const h = buildHarness();
    seed(h, { access_token: 'a', refresh_token: 'r', expires_at: new Date(0) });
    expect(await h.service.isAuthenticated('int-1')).toBe(true);
    seed(h, {
      access_token: 'a',
      expires_at: new Date(Date.now() + 3_600_000),
    });
    expect(await h.service.isAuthenticated('int-1')).toBe(true);
  });

  it('is false with no blob or an expiring access token and no refresh token', async () => {
    const h = buildHarness();
    expect(await h.service.isAuthenticated('int-1')).toBe(false);
    seed(h, { access_token: 'a', expires_at: new Date(Date.now() + 1000) });
    expect(await h.service.isAuthenticated('int-1')).toBe(false);
    seed(h, { access_token: 'a' });
    expect(await h.service.isAuthenticated('int-1')).toBe(false);
  });
});

describe('Token refresh', () => {
  it('two concurrent callers with an expired token share ONE /token refresh (no secret)', async () => {
    const fetchMock = routeFetch({
      token: {
        status: 200,
        body: { access_token: 'at-2', expires_in: 3600, token_type: 'Bearer' },
      },
    });
    const h = buildHarness({ tenant: 'organizations' });
    h.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({
        access_token: 'at-old',
        refresh_token: 'rt-1',
        expires_at: new Date(Date.now() - 1000),
      })
    );

    const [a, b] = await Promise.all([
      h.service.getValidAccessToken('int-1'),
      h.service.getValidAccessToken('int-1'),
    ]);

    expect(a).toEqual({ success: true, data: 'at-2' });
    expect(b).toEqual({ success: true, data: 'at-2' });
    const calls = tokenCalls(fetchMock);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(
      'https://login.microsoftonline.com/organizations/oauth2/v2.0/token'
    );
    const body = new URLSearchParams(String((calls[0][1] as RequestInit).body));
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('client_id')).toBe('client-123');
    expect(body.has('client_secret')).toBe(false);
    // Rotation-less response keeps the old refresh token.
    expect(storedBlob(h, 'int-1').refresh_token).toBe('rt-1');
  });

  it('returns a fresh token without any network call', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    h.keychain.set(
      `${KEYCHAIN_SERVICE}:int-1`,
      JSON.stringify({
        access_token: 'at-fresh',
        refresh_token: 'rt',
        expires_at: new Date(Date.now() + 3_600_000),
      })
    );
    expect(await h.service.getValidAccessToken('int-1')).toEqual({
      success: true,
      data: 'at-fresh',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Disconnect', () => {
  it('deletes the blob, marks disconnected, makes no network call, and is idempotent', async () => {
    const fetchMock = routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    await h.callbacks.get(start.state)!({ code: 'c', state: start.state });
    fetchMock.mockClear();

    expect(await h.service.disconnect('int-1')).toEqual({ success: true });
    expect(storedBlob(h, 'int-1')).toBeNull();
    const props = h.entities.get('int-1')!.properties;
    expect(props.status).toBe('disconnected');
    expect(typeof props.disconnected_at).toBe('string');
    expect(await h.service.hasStoredCredentials('int-1')).toBe(false);

    expect(await h.service.disconnect('int-1')).toEqual({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a plain Disconnect (no sign-in in flight) never stops the shared loopback', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);

    expect(await h.service.disconnect(id)).toEqual({ success: true });

    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('does not stop the loopback 6 min after an abandoned attempt (the host already stopped ours)', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    vi.advanceTimersByTime(6 * 60 * 1000);

    expect(await h.service.disconnect('int-1')).toEqual({ success: true });

    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
  });

  it('reports a failed entity write', async () => {
    const h = buildHarness();
    const result = await h.service.disconnect('missing');
    expect(result.success).toBe(false);
    expect(result.error).toBe('not found');
  });

  it('cancels an in-flight reconnect so a later callback cannot restore the grant', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const start = await startFlow(h);
    const staleHandler = h.callbacks.get(start.state)!;

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
    expect(h.callbacks.has(start.state)).toBe(false);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalled();

    await expect(
      staleHandler({ code: 'late-code', state: start.state })
    ).rejects.toThrow();
    expect(await h.service.handleCallback('late-code', start.state)).toEqual({
      success: false,
      error: 'Invalid or expired OAuth state',
    });
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
  });
});

describe('Disconnect while a reconnect callback is already running', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  /** Hold the `{status:'connected'}` write until released. */
  function holdConnectedWrite(h: Harness, outcome: { success: boolean }) {
    const gate = deferred<void>();
    const realUpdate = h.entityService.updateEntity.getMockImplementation()!;
    h.entityService.updateEntity.mockImplementation(
      async (id: string, props: Record<string, unknown>) => {
        if (props.status !== 'connected') return realUpdate(id, props);
        await gate.promise;
        return outcome.success
          ? realUpdate(id, props)
          : { success: false, error: 'db locked' };
      }
    );
    return gate;
  }

  it('Disconnect during the code exchange wins: the new grant is never written', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    h.secureStorage.setPassword.mockClear();
    const token = deferred<Response>();
    const fetchMock = vi.fn(async (input: unknown) =>
      String(input).includes('/oauth2/v2.0/token')
        ? token.promise
        : jsonResponse(200, DEFAULT_ME_BODY)
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const start = await startFlow(h);
    const pending = h.callbacks.get(start.state)!({
      code: 'c2',
      state: start.state,
    }).catch((error: unknown) => error);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    token.resolve(jsonResponse(200, SECOND_GRANT.body));

    expect(await pending).toBeInstanceOf(Error);
    expect(h.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
    expect(completed).not.toHaveBeenCalled();
  });

  it('Disconnect during the "connected" write wins: grant dropped, account stays disconnected', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    routeFetch({ token: SECOND_GRANT });
    const start = await startFlow(h);
    const gate = holdConnectedWrite(h, { success: true });
    const pending = h.callbacks.get(start.state)!({
      code: 'c2',
      state: start.state,
    }).catch((error: unknown) => error);
    await vi.waitFor(() =>
      expect(storedBlob(h, id)?.access_token).toBe('at-2')
    );

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    gate.resolve();

    expect(await pending).toBeInstanceOf(Error);
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
    expect(completed).not.toHaveBeenCalled();
  });

  // Disconnect lands before the new grant reaches the keychain, so its own
  // delete cannot clear that grant: the callback's rollback is all that does.
  it.each([['the previous-grant snapshot', 'getPassword']] as const)(
    'Disconnect during %s wins: the new grant is deleted, account stays disconnected',
    async (_step, method) => {
      routeFetch();
      const h = buildHarness();
      const id = await connectAccount(h);
      const completed = vi.fn();
      h.service.onOAuthCompleted(completed);
      routeFetch({ token: SECOND_GRANT });
      const start = await startFlow(h);
      const gate = deferred<void>();
      const keychainCall = h.secureStorage[method];
      const realCall = keychainCall.getMockImplementation()!;
      keychainCall.mockClear();
      keychainCall.mockImplementationOnce(async (...args: never[]) => {
        await gate.promise;
        return (realCall as (...a: never[]) => Promise<never>)(...args);
      });
      const pending = h.callbacks.get(start.state)!({
        code: 'c2',
        state: start.state,
      }).catch((error: unknown) => error);
      await vi.waitFor(() => expect(keychainCall).toHaveBeenCalled());

      expect(await h.service.disconnect(id)).toEqual({ success: true });
      gate.resolve();

      expect(await pending).toBeInstanceOf(Error);
      expect(storedBlob(h, id)).toBeNull();
      expect(h.entities.get(id)?.properties.status).toBe('disconnected');
      expect(completed).not.toHaveBeenCalled();
    }
  );

  // #935 serializes OAuthTokenStore writes and deletes per account, so a
  // Disconnect that lands mid-write waits for that write, then deletes the
  // new grant itself; the callback's post-store check still refuses it.
  it('Disconnect during the new-grant keychain write waits for it, then deletes it: account stays disconnected', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    const completed = vi.fn();
    h.service.onOAuthCompleted(completed);
    routeFetch({ token: SECOND_GRANT });
    const start = await startFlow(h);
    const gate = deferred<void>();
    const realSet = h.secureStorage.setPassword.getMockImplementation()!;
    h.secureStorage.setPassword.mockClear();
    h.secureStorage.setPassword.mockImplementationOnce(
      async (...args: Parameters<typeof realSet>) => {
        await gate.promise;
        return realSet(...args);
      }
    );
    const pending = h.callbacks.get(start.state)!({
      code: 'c2',
      state: start.state,
    }).catch((error: unknown) => error);
    await vi.waitFor(() =>
      expect(h.secureStorage.setPassword).toHaveBeenCalled()
    );

    let disconnected = false;
    const disconnecting = h.service.disconnect(id).then((result) => {
      disconnected = true;
      return result;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(disconnected).toBe(false);
    gate.resolve();

    expect(await disconnecting).toEqual({ success: true });
    expect(await pending).toBeInstanceOf(Error);
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
    expect(completed).not.toHaveBeenCalled();
  });

  it('a failed "connected" write after a Disconnect does not restore the previous grant', async () => {
    routeFetch();
    const h = buildHarness();
    const id = await connectAccount(h);
    routeFetch({ token: SECOND_GRANT });
    const start = await startFlow(h);
    const gate = holdConnectedWrite(h, { success: false });
    const pending = h.service.handleCallback('c2', start.state);
    await vi.waitFor(() =>
      expect(storedBlob(h, id)?.access_token).toBe('at-2')
    );

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    gate.resolve();

    expect(await pending).toMatchObject({ success: false });
    expect(storedBlob(h, id)).toBeNull();
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
  });

  it('a first sign-in whose exchange fails after a Disconnect stays disconnected, not error', async () => {
    const h = buildHarness();
    const token = deferred<Response>();
    const fetchMock = vi.fn(async (input: unknown) =>
      String(input).includes('/oauth2/v2.0/token')
        ? token.promise
        : jsonResponse(200, DEFAULT_ME_BODY)
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const start = await startFlow(h);
    const id = start.integration_id;
    const pending = h.service.handleCallback('c', start.state);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    token.resolve(jsonResponse(400, { error: 'invalid_grant' }));

    expect(await pending).toMatchObject({ success: false });
    expect(storedBlob(h, id)).toBeNull();
    // Disconnect's `disconnected` stands — the failed attempt never writes `error` over it.
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
  });

  it('a first sign-in refused by consent after a Disconnect stays disconnected, not error', async () => {
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    const id = start.integration_id;
    const consent = deferred<ActivationConsentRefusal | null>();
    h.consentGate.mockImplementationOnce(() => consent.promise);
    const pending = h.service.handleCallback('c', start.state);
    await vi.waitFor(() => expect(h.consentGate).toHaveBeenCalledTimes(2));

    expect(await h.service.disconnect(id)).toEqual({ success: true });
    consent.resolve({
      code: 'CONSENT_REQUIRED',
      error: 'Consent for Outlook is missing or has been withdrawn',
    });

    expect(await pending).toMatchObject({ success: false });
    expect(h.entities.get(id)?.properties.status).toBe('disconnected');
  });
});

describe('dispose', () => {
  it('unregisters every in-flight callback and drops listeners', async () => {
    routeFetch();
    const h = buildHarness();
    const listener = vi.fn();
    h.service.onOAuthCompleted(listener);
    const start = await startFlow(h);
    const handler = h.callbacks.get(start.state)!;

    h.service.dispose();

    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
    expect(h.callbacks.size).toBe(0);
    // A live attempt held the loopback server, so it is ours to stop.
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    // Even if the host still fired the stale handler, nothing completes.
    await expect(handler({ code: 'c', state: start.state })).rejects.toThrow();
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not stop the server 6 min after start (the host already stopped ours)', async () => {
    vi.useFakeTimers();
    routeFetch();
    const h = buildHarness();
    const start = await startFlow(h);
    vi.advanceTimersByTime(LOOPBACK_SERVER_TIMEOUT_MS + 60 * 1000);

    h.service.dispose();

    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
    expect(h.oauth.unregisterCallback).toHaveBeenCalledWith(start.state);
  });

  it('leaves the loopback server alone when no attempt of ours is live', () => {
    const h = buildHarness();
    h.service.dispose();
    expect(h.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('survives a throwing stopLoopbackServer', async () => {
    routeFetch();
    const h = buildHarness();
    await startFlow(h);
    h.oauth.stopLoopbackServer.mockImplementationOnce(() => {
      throw new Error('already stopped');
    });
    expect(() => h.service.dispose()).not.toThrow();
  });

  it('lists the integration via getIntegration', async () => {
    const h = buildHarness();
    expect(await h.service.getIntegration()).toBeNull();
    await startFlow(h);
    expect((await h.service.getIntegration())?.id).toBe('int-1');
  });
});

describe('KG read failure', () => {
  it('getIntegration rejects instead of reporting "no integration"', async () => {
    const h = buildHarness();
    h.entityService.queryEntities.mockResolvedValueOnce({
      success: false,
      error: 'SQLITE_BUSY',
    } as never);

    await expect(h.service.getIntegration()).rejects.toThrow('SQLITE_BUSY');
  });

  it('startOAuthFlow never creates a duplicate entity on a failed lookup, and stops its own loopback', async () => {
    routeFetch();
    const h = buildHarness();
    await connectAccount(h);
    h.oauth.stopLoopbackServer.mockClear();
    h.entityService.queryEntities.mockResolvedValueOnce({
      success: false,
      error: 'SQLITE_BUSY',
    } as never);

    const result = await h.service.startOAuthFlow();

    expect(result).toEqual({ success: false, error: 'SQLITE_BUSY' });
    expect(h.entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(h.entities.size).toBe(1);
    expect(h.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(h.electron.openExternalUrl).toHaveBeenCalledTimes(1);
  });
});
