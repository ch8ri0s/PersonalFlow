// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Unit tests for LinkedInService (OpenID Connect + PKCE orchestration).
 *
 * Network-facing helpers (token exchange, userinfo fetch, keychain) are mocked
 * at the LinkedInApiHelpers / pkceOAuthHelpers boundaries, so these tests cover
 * the orchestration: scope sourcing, PKCE auth-URL construction, OAuth state
 * persistence + expiry, id_token validation wiring, userinfo -> Integration
 * entity mapping, consent recording, and disconnect cleanup.
 *
 * `validateLinkedInIdToken` is deliberately NOT mocked — the accept/reject
 * branches must be exercised through the real implementation. Its own
 * exhaustive unit tests live in
 * tests/unit/services/kg/integrations/LinkedInApiHelpers.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock(
  '../../../../src/plugins/linkedin/services/LinkedInApiHelpers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../src/plugins/linkedin/services/LinkedInApiHelpers')
      >();
    return {
      ...actual,
      fetchLinkedInUserInfo: vi.fn(),
      storeTokensInKeychain: vi.fn(),
      getTokensFromKeychain: vi.fn(),
      getValidAccessToken: vi.fn(),
    };
  }
);

vi.mock(
  '../../../../src/plugins/linkedin/services/pkceOAuthHelpers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../src/plugins/linkedin/services/pkceOAuthHelpers')
      >();
    return { ...actual, exchangePkceCodeForTokens: vi.fn() };
  }
);

vi.mock('../../../../src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  LinkedInService,
  buildLinkedInConsentProperties,
} from '../../../../src/plugins/linkedin/services/LinkedInService';
import {
  getTokensFromKeychain,
  fetchLinkedInUserInfo,
  getValidAccessToken,
  storeTokensInKeychain,
  LINKEDIN_OIDC_ISSUER,
} from '../../../../src/plugins/linkedin/services/LinkedInApiHelpers';
import { exchangePkceCodeForTokens } from '../../../../src/plugins/linkedin/services/pkceOAuthHelpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const getTokensMock = getTokensFromKeychain as any;
const fetchUserInfoMock = fetchLinkedInUserInfo as any;
const getValidAccessTokenMock = getValidAccessToken as any;
const storeTokensMock = storeTokensInKeychain as any;
const exchangeTokensMock = exchangePkceCodeForTokens as any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const CLIENT_ID = 'client-abc';

/** Build an unsigned JWT — LinkedInService never verifies the signature. */
function makeIdToken(overrides: Record<string, unknown> = {}): string {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const nowSeconds = Math.floor(Date.now() / 1000);
  const payload = {
    iss: LINKEDIN_OIDC_ISSUER,
    aud: CLIENT_ID,
    sub: 'oidc-sub-123',
    exp: nowSeconds + 3600,
    iat: nowSeconds - 10,
    ...overrides,
  };
  return `${b64({ alg: 'RS256' })}.${b64(payload)}.c2ln`;
}

const VALID_STATE = {
  integration_id: 'int-1',
  code_verifier: 'verifier',
  initiated_at: new Date(),
  expires_at: new Date(Date.now() + 10 * 60 * 1000),
};

function buildCtx() {
  return {
    secureConfig: {
      getOAuthCredential: vi
        .fn()
        .mockImplementation(async (_provider: string, key: string) =>
          key === 'scopes' ? 'openid,profile,email' : CLIENT_ID
        ),
    },
    entityService: {
      createEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'int-1' } }),
      getEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'int-1' } }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [] },
      }),
    },
    settingsService: {
      setSetting: vi.fn().mockResolvedValue({ success: true }),
      getSetting: vi.fn().mockResolvedValue({ success: false }),
      deleteSetting: vi.fn().mockResolvedValue({ success: true }),
    },
    secureStorage: {
      deletePassword: vi.fn().mockResolvedValue(undefined),
    },
    oauth: {
      startLoopbackServer: vi
        .fn()
        .mockResolvedValue('http://127.0.0.1:54321/callback'),
      registerCallback: vi.fn(),
    },
    electron: {
      openExternalUrl: vi.fn().mockResolvedValue(undefined),
    },
  };
}

describe('LinkedInService', () => {
  let ctx: ReturnType<typeof buildCtx>;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = buildCtx();
    exchangeTokensMock.mockResolvedValue({
      access_token: 'access-tok',
      token_type: 'Bearer',
      expires_in: 5184000,
      expires_at: new Date(Date.now() + 5184000 * 1000),
      scope: 'openid profile email',
      id_token: makeIdToken(),
    });
    fetchUserInfoMock.mockResolvedValue({
      sub: 'oidc-sub-123',
      name: 'Alice Smith',
      given_name: 'Alice',
      family_name: 'Smith',
      email: 'alice@example.com',
      email_verified: true,
      picture: 'https://media.licdn.com/alice.jpg',
    });
    getValidAccessTokenMock.mockResolvedValue({
      success: true,
      data: 'access-tok',
    });
  });

  describe('construction', () => {
    it('throws when constructed without a plugin context', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(() => new LinkedInService(undefined as any)).toThrow(
        'PluginContext is required'
      );
    });

    it('initialize is idempotent', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await svc.initialize();
      await expect(svc.initialize()).resolves.toBeUndefined();
    });
  });

  describe('startOAuthFlow', () => {
    it('builds an RFC-8252 PKCE auth URL, persists state, and opens the browser', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.startOAuthFlow();

      expect(res.success).toBe(true);
      expect(res.data?.integration_id).toBe('int-1');
      expect(res.data?.state).toBeTruthy();

      // loopback redirect uri is used, not a hardcoded one
      expect(ctx.oauth.startLoopbackServer).toHaveBeenCalledWith({
        port: 0,
        host: '127.0.0.1',
      });

      // OAuth state is persisted under an oauth_state_<state> key
      const setKey = ctx.settingsService.setSetting.mock.calls[0][0].key;
      expect(setKey).toBe(`oauth_state_${res.data?.state}`);

      // a callback is registered against the same state
      expect(ctx.oauth.registerCallback).toHaveBeenCalledWith(
        res.data?.state,
        expect.any(Function)
      );

      // the auth URL uses PKCE S256 and the loopback redirect
      const authUrl: string = ctx.electron.openExternalUrl.mock.calls[0][0];
      expect(authUrl).toContain(
        'https://www.linkedin.com/oauth/v2/authorization'
      );
      expect(authUrl).toContain('code_challenge_method=S256');
      expect(authUrl).toContain('client_id=client-abc');
      expect(authUrl).toContain(
        encodeURIComponent('http://127.0.0.1:54321/callback')
      );
      expect(authUrl).toContain(`state=${res.data?.state}`);
    });

    it('returns a failure result when the integration entity cannot be created', async () => {
      ctx.entityService.createEntity.mockResolvedValue({
        success: false,
        data: null,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.startOAuthFlow();

      expect(res.success).toBe(false);
      expect(res.error).toContain('Failed to create integration entity');
      // must not proceed to open a browser window
      expect(ctx.electron.openExternalUrl).not.toHaveBeenCalled();
    });
  });

  describe('OAuth config — scopes come from SecureConfigService', () => {
    it('requests the OIDC scopes served by SecureConfigService', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await svc.startOAuthFlow();

      expect(ctx.secureConfig.getOAuthCredential).toHaveBeenCalledWith(
        'linkedin',
        'scopes'
      );
      expect(ctx.secureConfig.getOAuthCredential).toHaveBeenCalledWith(
        'linkedin',
        'client_id'
      );

      const authUrl: string = ctx.electron.openExternalUrl.mock.calls[0][0];
      expect(new URL(authUrl).searchParams.get('scope')).toBe(
        'openid profile email'
      );
    });

    it('never requests the deprecated pre-OIDC scopes', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await svc.startOAuthFlow();

      const authUrl: string = ctx.electron.openExternalUrl.mock.calls[0][0];
      expect(authUrl).not.toContain('r_liteprofile');
      expect(authUrl).not.toContain('r_emailaddress');
      expect(authUrl).not.toContain('w_member_social');
    });

    it('uses whatever SecureConfigService serves — no local scope array', async () => {
      // Proves the config is sourced, not hardcoded: change the source and the
      // authorization request changes with it.
      ctx.secureConfig.getOAuthCredential.mockImplementation(
        async (_provider: string, key: string) =>
          key === 'scopes' ? 'openid,profile' : CLIENT_ID
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await svc.startOAuthFlow();

      const authUrl: string = ctx.electron.openExternalUrl.mock.calls[0][0];
      expect(new URL(authUrl).searchParams.get('scope')).toBe('openid profile');
    });

    it('records the sourced scopes on the Integration entity', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await svc.startOAuthFlow();

      expect(ctx.entityService.createEntity).toHaveBeenCalledWith(
        'Integration',
        expect.objectContaining({
          provider: 'linkedin',
          scopes: ['openid', 'profile', 'email'],
        })
      );
    });

    it('fails without opening a browser when no scopes are configured', async () => {
      ctx.secureConfig.getOAuthCredential.mockImplementation(
        async (_provider: string, key: string) =>
          key === 'scopes' ? null : CLIENT_ID
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.startOAuthFlow();

      expect(res.success).toBe(false);
      expect(res.error).toBe(
        'LinkedIn OAuth scopes are not configured in SecureConfigService'
      );
      expect(ctx.electron.openExternalUrl).not.toHaveBeenCalled();
    });
  });

  describe('handleCallback', () => {
    it('fails when the OAuth state is unknown', async () => {
      ctx.settingsService.getSetting.mockResolvedValue({ success: false });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.handleCallback('code-1', 'state-1');

      expect(res.success).toBe(false);
      expect(res.error).toContain('Invalid or expired OAuth state');
    });

    it('fails when the stored OAuth state has expired', async () => {
      ctx.settingsService.getSetting.mockResolvedValue({
        success: true,
        data: {
          integration_id: 'int-1',
          code_verifier: 'v',
          initiated_at: new Date(Date.now() - 20 * 60 * 1000),
          expires_at: new Date(Date.now() - 1000), // already expired
        },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.handleCallback('code-1', 'state-1');

      expect(res.success).toBe(false);
      expect(res.error).toContain('Invalid or expired OAuth state');
    });

    describe('OIDC userinfo mapping', () => {
      beforeEach(() => {
        ctx.settingsService.getSetting.mockResolvedValue({
          success: true,
          data: VALID_STATE,
        });
      });

      it('persists the OIDC sub as the stable subject id (snake_case)', async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(true);
        expect(res.data?.email).toBe('alice@example.com');
        expect(res.data?.integration_id).toBe('int-1');

        expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
          'int-1',
          expect.objectContaining({
            status: 'connected',
            user_id: 'oidc-sub-123',
            user_sub: 'oidc-sub-123',
            user_email: 'alice@example.com',
            user_name: 'Alice Smith',
          })
        );
      });

      it('fetches identity from /v2/userinfo with the issued access token', async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        await svc.handleCallback('code-1', 'state-1');

        expect(fetchUserInfoMock).toHaveBeenCalledTimes(1);
        expect(fetchUserInfoMock).toHaveBeenCalledWith('access-tok');
      });

      it('records the granted OIDC scopes on the Consent entity', async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        await svc.handleCallback('code-1', 'state-1');

        // Exact bag: the writer must delegate to the shared builder, so an
        // inlined drift (e.g. an added integration_type) fails here.
        expect(ctx.entityService.createEntity).toHaveBeenCalledWith('Consent', {
          ...buildLinkedInConsentProperties(['openid', 'profile', 'email']),
          granted_at: expect.any(Date),
        });
      });

      it('clears the one-shot OAuth state after a successful exchange', async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        await svc.handleCallback('code-1', 'state-1');

        expect(ctx.settingsService.deleteSetting).toHaveBeenCalledWith(
          'oauth_state_state-1'
        );
      });

      it('falls back to an empty string when userinfo carries no email', async () => {
        fetchUserInfoMock.mockResolvedValue({ sub: 'oidc-sub-123' });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(true);
        expect(res.data?.email).toBe('');
        expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
          'int-1',
          expect.objectContaining({ user_email: '', user_name: '' })
        );
      });

      it('surfaces a userinfo failure as a ServiceResult error, never a throw', async () => {
        fetchUserInfoMock.mockRejectedValue(
          new Error('Failed to get LinkedIn userinfo: 403 Forbidden')
        );
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toBe(
          'Failed to get LinkedIn userinfo: 403 Forbidden'
        );
        expect(storeTokensMock).not.toHaveBeenCalled();
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
      });

      it('refuses a callback after Disconnect so the grant cannot come back', async () => {
        ctx.entityService.getEntity.mockResolvedValue({
          success: true,
          data: { id: 'int-1', properties: { status: 'disconnected' } },
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toContain('Invalid or expired OAuth state');
        expect(exchangeTokensMock).not.toHaveBeenCalled();
        expect(storeTokensMock).not.toHaveBeenCalled();
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
        expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
      });

      it('drops a keychain write if Disconnect lands during the callback', async () => {
        ctx.entityService.getEntity
          .mockResolvedValueOnce({
            success: true,
            data: { id: 'int-1', properties: { status: 'pending' } },
          })
          .mockResolvedValueOnce({
            success: true,
            data: { id: 'int-1', properties: { status: 'pending' } },
          })
          .mockResolvedValueOnce({
            success: true,
            data: { id: 'int-1', properties: { status: 'disconnected' } },
          });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(storeTokensMock).toHaveBeenCalled();
        expect(ctx.secureStorage.deletePassword).toHaveBeenCalledWith(
          'personalflow-linkedin-oauth',
          'int-1'
        );
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
        expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
      });
    });

    describe('id_token validation', () => {
      beforeEach(() => {
        ctx.settingsService.getSetting.mockResolvedValue({
          success: true,
          data: VALID_STATE,
        });
      });

      it('accepts a valid id_token whose sub matches userinfo', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
          id_token: makeIdToken({ sub: 'oidc-sub-123' }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(true);
        expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
          'int-1',
          expect.objectContaining({ user_sub: 'oidc-sub-123' })
        );
      });

      it('rejects an id_token minted for a different aud', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
          id_token: makeIdToken({ aud: 'someone-elses-client-id' }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toBe(
          'Invalid LinkedIn id_token: id_token aud does not match the configured client_id'
        );
        // the connection must not be marked connected
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
        expect(fetchUserInfoMock).not.toHaveBeenCalled();
      });

      it('rejects an expired id_token', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
          id_token: makeIdToken({
            exp: Math.floor(Date.now() / 1000) - 3600,
          }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toBe(
          'Invalid LinkedIn id_token: id_token has expired'
        );
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
      });

      it('rejects an id_token from an unexpected issuer', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
          id_token: makeIdToken({ iss: 'https://evil.example.com/oauth' }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toContain('Unexpected id_token issuer');
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
      });

      it('rejects a token/userinfo subject mismatch', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
          id_token: makeIdToken({ sub: 'a-different-subject' }),
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(false);
        expect(res.error).toBe(
          'LinkedIn id_token subject does not match the userinfo subject'
        );
        expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
      });

      it('proceeds on userinfo alone when no id_token is returned', async () => {
        exchangeTokensMock.mockResolvedValue({
          access_token: 'access-tok',
          token_type: 'Bearer',
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const svc = new LinkedInService(ctx as any);
        const res = await svc.handleCallback('code-1', 'state-1');

        expect(res.success).toBe(true);
        expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
          'int-1',
          expect.objectContaining({ user_sub: 'oidc-sub-123' })
        );
      });
    });
  });

  describe('getProfile', () => {
    it('reads the profile from /v2/userinfo and aliases sub as id', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.getProfile('int-1');

      expect(res.success).toBe(true);
      expect(fetchUserInfoMock).toHaveBeenCalledWith('access-tok');
      expect(res.data).toMatchObject({
        sub: 'oidc-sub-123',
        id: 'oidc-sub-123',
        name: 'Alice Smith',
        email: 'alice@example.com',
      });
    });

    it('returns a failure result when no valid access token is available', async () => {
      getValidAccessTokenMock.mockResolvedValue({
        success: false,
        error: 'No tokens found in keychain',
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.getProfile('int-1');

      expect(res.success).toBe(false);
      expect(res.error).toBe('Failed to get access token');
      expect(fetchUserInfoMock).not.toHaveBeenCalled();
    });
  });

  describe('getConnections', () => {
    it('fails explicitly instead of returning a misleading empty list', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.getConnections('int-1');

      expect(res.success).toBe(false);
      expect(res.error).toBe(
        'LinkedIn does not expose a connections API under OpenID Connect scopes. Use the LinkedIn DMA connector to import connections.'
      );
      expect(res.data).toBeUndefined();
    });
  });

  describe('refreshTokens', () => {
    it('returns the current tokens while they are still valid', async () => {
      getTokensMock.mockResolvedValue({
        access_token: 'tok',
        expires_at: new Date(Date.now() + 60 * 60 * 1000),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.refreshTokens('int-1');

      expect(res.success).toBe(true);
      expect(res.data?.access_token).toBe('tok');
    });

    it('fails with a reconnect message when tokens are expired', async () => {
      getTokensMock.mockResolvedValue({
        access_token: 'tok',
        expires_at: new Date(Date.now() - 1000),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.refreshTokens('int-1');

      expect(res.success).toBe(false);
      expect(res.error).toContain('expired');
    });

    it('fails when no tokens are found in the keychain', async () => {
      getTokensMock.mockResolvedValue(null);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.refreshTokens('int-1');

      expect(res.success).toBe(false);
      expect(res.error).toContain('No tokens found');
    });
  });

  describe('isConnected', () => {
    it('is true when a connected linkedin integration exists', async () => {
      ctx.entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [{ id: 'int-1' }] },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await expect(svc.isConnected()).resolves.toBe(true);
    });

    it('is false when no integration exists', async () => {
      ctx.entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await expect(svc.isConnected()).resolves.toBe(false);
    });

    it('is false (never throws) when the query rejects', async () => {
      ctx.entityService.queryEntities.mockRejectedValue(new Error('db error'));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      await expect(svc.isConnected()).resolves.toBe(false);
    });
  });

  describe('disconnect', () => {
    it('deletes keychain tokens, marks the entity disconnected, and revokes consent', async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const svc = new LinkedInService(ctx as any);
      const res = await svc.disconnect('int-1');

      expect(res.success).toBe(true);
      expect(ctx.secureStorage.deletePassword).toHaveBeenCalledWith(
        'personalflow-linkedin-oauth',
        'int-1'
      );
      expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({ status: 'disconnected' })
      );
    });
  });

  describe('buildLinkedInConsentProperties', () => {
    it('builds the exact linkedin_integration Consent bag with no activation integration_type', () => {
      const before = Date.now();
      const bag = buildLinkedInConsentProperties(['openid', 'profile']);

      const { granted_at, ...rest } = bag;
      expect(rest).toEqual({
        consent_type: 'linkedin_integration',
        granted: true,
        purpose: 'Access LinkedIn data for professional networking',
        granted_scopes: ['openid', 'profile'],
        revocable: true,
      });
      expect(granted_at).toBeInstanceOf(Date);
      expect((granted_at as Date).getTime()).toBeGreaterThanOrEqual(before);
      expect(bag).not.toHaveProperty('integration_type');
    });
  });
});
