/**
 * GmailOAuthStateStore — focused unit tests on the in-flight state store.
 *
 * Phase E composed `GmailOAuthStateStore` out of the previous trio of
 * private methods on `GmailOAuthService`. These tests target the store
 * class directly so the contract (split storage between keychain and
 * SettingsService, ISO-string parsing, expiry-driven cleanup) is pinned
 * without driving it through the full OAuth flow.
 *
 * The pierce-style coverage that previously lived in `oauth.test.ts` is
 * still kept (now retargeted to `oauthStateStore`) — it verifies the
 * sub-service is wired to a real store instance. These tests verify the
 * store's own behavior in isolation.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailOAuthStateStore } from '../../../../../../src/plugins/gmail/services/oauth/GmailOAuthStateStore';
import type { OAuthState } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';
import type { SettingsService } from '../../../../../../src/services/kg/SettingsService';
import type { SecureStorage } from '../../../../../../src/plugins/core/ElectronConnectorContext';

const KEYCHAIN_SERVICE = 'PersonalFlow-Gmail-OAuth-State';

interface Harness {
  store: GmailOAuthStateStore;
  secureStorage: SecureStorage;
  settingsService: SettingsService;
}

function buildHarness(): Harness {
  const secureStorage: SecureStorage = {
    setPassword: vi.fn().mockResolvedValue(undefined),
    getPassword: vi.fn().mockResolvedValue(null),
    deletePassword: vi.fn().mockResolvedValue(true),
  };
  const settingsService = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
    deleteSetting: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as SettingsService;

  return {
    store: new GmailOAuthStateStore(secureStorage, settingsService),
    secureStorage,
    settingsService,
  };
}

function makeState(overrides: Partial<OAuthState> = {}): OAuthState {
  return {
    integration_id: 'int-123',
    code_verifier: 'verifier-secret',
    initiated_at: new Date('2026-05-08T12:00:00Z'),
    expires_at: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes from now
    ...overrides,
  };
}

describe('GmailOAuthStateStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ──────────────────────────────────────────────────────────────────────
  // store
  // ──────────────────────────────────────────────────────────────────────
  describe('store', () => {
    it('writes code_verifier to the keychain under the canonical service name', async () => {
      const { store, secureStorage } = buildHarness();
      const data = makeState({ code_verifier: 'verifier-1' });

      await store.store('state-A', data);

      expect(secureStorage.setPassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        'state-A',
        'verifier-1'
      );
    });

    it('writes a settings entry under oauth_state_<state> WITHOUT code_verifier', async () => {
      const { store, settingsService } = buildHarness();
      const data = makeState({ code_verifier: 'leak-bait' });

      await store.store('state-A', data);

      expect(settingsService.setSetting).toHaveBeenCalledTimes(1);
      const arg = (settingsService.setSetting as ReturnType<typeof vi.fn>).mock
        .calls[0][0];
      expect(arg.key).toBe('oauth_state_state-A');
      // The settings entry must not contain the secret — it lives in keychain.
      expect(arg.value.code_verifier).toBeUndefined();
      expect(arg.value.integration_id).toBe(data.integration_id);
      expect(arg.value.initiated_at).toBe(data.initiated_at);
      expect(arg.value.expires_at).toBe(data.expires_at);
    });

    it('skips the keychain write when code_verifier is undefined', async () => {
      const { store, secureStorage } = buildHarness();
      const data = makeState({ code_verifier: undefined });

      await store.store('state-A', data);

      expect(secureStorage.setPassword).not.toHaveBeenCalled();
    });

    it('propagates keychain failures (caller decides whether to retry / abort)', async () => {
      const { store, secureStorage } = buildHarness();
      (
        secureStorage.setPassword as ReturnType<typeof vi.fn>
      ).mockRejectedValueOnce(new Error('keychain locked'));

      await expect(
        store.store('state-A', makeState({ code_verifier: 'v' }))
      ).rejects.toThrow('keychain locked');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // retrieve
  // ──────────────────────────────────────────────────────────────────────
  describe('retrieve', () => {
    it('returns null when the settings entry is missing', async () => {
      const { store } = buildHarness();
      // Default getSetting mock returns { success: false }
      const result = await store.retrieve('absent-state');
      expect(result).toBeNull();
    });

    it('returns null when settings.success is true but data is empty', async () => {
      const { store, settingsService } = buildHarness();
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: null,
      });
      expect(await store.retrieve('absent-state')).toBeNull();
    });

    it('returns null AND wipes the keychain entry when expires_at is past', async () => {
      const { store, settingsService, secureStorage } = buildHarness();
      const expired = new Date(Date.now() - 60 * 1000); // 1 minute ago
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date(Date.now() - 11 * 60 * 1000),
          expires_at: expired,
        },
      });

      const result = await store.retrieve('expired-state');

      expect(result).toBeNull();
      // Abandoned auth attempts must not leave PKCE verifiers in the keychain.
      expect(secureStorage.deletePassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        'expired-state'
      );
    });

    it('joins the keychain code_verifier into the returned record on success', async () => {
      const { store, settingsService, secureStorage } = buildHarness();
      const future = new Date(Date.now() + 5 * 60 * 1000);
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date(),
          expires_at: future,
        },
      });
      (
        secureStorage.getPassword as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce('fetched-verifier');

      const result = await store.retrieve('valid-state');

      expect(result).not.toBeNull();
      expect(result!.integration_id).toBe('int-123');
      expect(result!.code_verifier).toBe('fetched-verifier');
      expect(secureStorage.getPassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        'valid-state'
      );
    });

    it('returns code_verifier=undefined when the keychain has nothing for this state', async () => {
      const { store, settingsService, secureStorage } = buildHarness();
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date(),
          expires_at: new Date(Date.now() + 60 * 1000),
        },
      });
      (
        secureStorage.getPassword as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce(null);

      const result = await store.retrieve('partial-state');

      expect(result).not.toBeNull();
      expect(result!.code_verifier).toBeUndefined();
    });

    it('parses ISO-string dates back into Date instances', async () => {
      // SettingsService may serialize Dates to JSON ISO strings depending on
      // its storage backend; the store must reverse this.
      const { store, settingsService, secureStorage } = buildHarness();
      const futureIso = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const initiatedIso = new Date(Date.now() - 60 * 1000).toISOString();
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: initiatedIso,
          expires_at: futureIso,
        },
      });
      (
        secureStorage.getPassword as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce('v');

      const result = await store.retrieve('iso-state');

      expect(result).not.toBeNull();
      expect(result!.expires_at).toBeInstanceOf(Date);
      expect(result!.initiated_at).toBeInstanceOf(Date);
      expect(result!.expires_at.toISOString()).toBe(futureIso);
      expect(result!.initiated_at.toISOString()).toBe(initiatedIso);
    });

    it('parses an ISO-string expires_at when checking expiry (not a string-vs-Date comparison)', async () => {
      // Important: if the store compared `Date > string` it would coerce both
      // to NaN and short-circuit incorrectly. This test pins the parsed-Date
      // expiry path through the ISO branch.
      const { store, settingsService, secureStorage } = buildHarness();
      const expiredIso = new Date(Date.now() - 60 * 1000).toISOString();
      (
        settingsService.getSetting as ReturnType<typeof vi.fn>
      ).mockResolvedValueOnce({
        success: true,
        data: {
          integration_id: 'int-123',
          initiated_at: new Date(),
          expires_at: expiredIso,
        },
      });

      const result = await store.retrieve('expired-iso-state');

      expect(result).toBeNull();
      expect(secureStorage.deletePassword).toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────
  describe('delete', () => {
    it('deletes both the settings entry and the keychain entry', async () => {
      const { store, settingsService, secureStorage } = buildHarness();

      await store.delete('state-Z');

      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        'oauth_state_state-Z'
      );
      expect(secureStorage.deletePassword).toHaveBeenCalledWith(
        KEYCHAIN_SERVICE,
        'state-Z'
      );
    });
  });
});
