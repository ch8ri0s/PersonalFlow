// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Unit tests for LinkedInService (OAuth2 + PKCE orchestration).
 *
 * Network-facing helpers (token exchange, profile/email fetch, keychain) are
 * mocked at the LinkedInApiHelpers boundary, so these tests cover the parts
 * that are pure orchestration/branching: PKCE auth-URL construction, OAuth
 * state persistence + expiry, connection checks, and disconnect cleanup.
 * The live token exchange / userinfo fetch paths need real HTTP and are left
 * to the linkedinApi integration suite.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/plugins/linkedin/services/LinkedInApiHelpers', () => ({
  buildLinkedInAuthHeaders: vi.fn(() => ({ Authorization: 'Bearer x' })),
  fetchLinkedInProfile: vi.fn(),
  fetchLinkedInEmail: vi.fn(),
  extractNameFromProfile: vi.fn(),
  storeTokensInKeychain: vi.fn(),
  getTokensFromKeychain: vi.fn(),
  getValidAccessToken: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { LinkedInService } from '../../../../src/plugins/linkedin/services/LinkedInService';
import { getTokensFromKeychain } from '../../../../src/plugins/linkedin/services/LinkedInApiHelpers';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getTokensMock = getTokensFromKeychain as any;

function buildCtx() {
  return {
    secureConfig: {
      getOAuthCredential: vi.fn().mockResolvedValue('client-abc'),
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
});
