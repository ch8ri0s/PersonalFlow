// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth in-flight state store.
 *
 * Phase E of the GmailService god-class split. The trio
 * `storeOAuthState` / `retrieveOAuthState` / `deleteOAuthState` previously
 * lived as private methods on `GmailOAuthService`. They aren't pure
 * helpers — they touch the keychain *and* the settings store — so the
 * Phase A/C/D pattern (free functions) doesn't fit. Instead this small
 * composed class owns the two dependencies, exposes a tight three-method
 * API, and lets `GmailOAuthService` hold a single instance.
 *
 * Storage split (security-driven):
 *   - PKCE `code_verifier` → OS keychain (`PersonalFlow-Gmail-OAuth-State`),
 *     because it's a secret and Settings are plaintext SQLite.
 *   - Everything else (`integration_id`, timestamps) → Settings under
 *     `oauth_state_${state}`, because it's not sensitive and SettingsService
 *     is the natural home for short-lived metadata.
 *
 * `retrieve` is the only consumer that joins the two back together; it also
 * enforces the 10-minute expiry window and proactively wipes the keychain
 * entry when a record is found expired so we don't leak verifiers across
 * abandoned auth attempts.
 */

import { logger } from '../../../../utils/logger.js';
import type { SettingsService } from '../../../../services/kg/SettingsService';
import type { SecureStorage } from '../../../core/ElectronConnectorContext';
import type { OAuthState } from './gmailOAuthTypes';

const KEYCHAIN_SERVICE = 'PersonalFlow-Gmail-OAuth-State';

function settingsKeyFor(state: string): string {
  return `oauth_state_${state}`;
}

export class GmailOAuthStateStore {
  constructor(
    private readonly secureStorage: SecureStorage,
    private readonly settingsService: SettingsService
  ) {}

  /**
   * Persist an in-flight OAuth state record.
   *
   * The PKCE `code_verifier` (when present) goes to the OS keychain;
   * everything else goes to SettingsService. Settings entries store dates
   * as their JSON representation — `retrieve` reverses this back into Date
   * instances.
   */
  async store(state: string, data: OAuthState): Promise<void> {
    if (data.code_verifier) {
      await this.secureStorage.setPassword(
        KEYCHAIN_SERVICE,
        state,
        data.code_verifier
      );
    }

    // Settings entry intentionally omits code_verifier (kept in keystore).
    const dataToStore = {
      integration_id: data.integration_id,
      initiated_at: data.initiated_at,
      expires_at: data.expires_at,
    };

    await this.settingsService.setSetting({
      key: settingsKeyFor(state),
      value: dataToStore,
    });
  }

  /**
   * Retrieve and reassemble an in-flight OAuth state record.
   *
   * Returns `null` and proactively wipes the keychain entry if the record
   * is missing from settings or its `expires_at` is past — abandoned auth
   * attempts must not leave PKCE verifiers in the keychain indefinitely.
   *
   * Date fields stored as ISO strings (when SettingsService serialized
   * them) are parsed back into Date instances so callers get a consistent
   * shape regardless of SettingsService's storage backend.
   */
  async retrieve(state: string): Promise<OAuthState | null> {
    const result = await this.settingsService.getSetting(settingsKeyFor(state));
    if (!result.success || !result.data) {
      logger.warn('OAuth state not found in settings', {
        state: state.substring(0, 10) + '...',
      });
      return null;
    }

    const stateData = result.data as Omit<OAuthState, 'code_verifier'>;

    // Convert date strings to Date objects if SettingsService deserialized
    // the JSON representation rather than returning the original Date.
    const expiresAt =
      typeof stateData.expires_at === 'string'
        ? new Date(stateData.expires_at)
        : stateData.expires_at;

    const initiatedAt =
      typeof stateData.initiated_at === 'string'
        ? new Date(stateData.initiated_at)
        : stateData.initiated_at;

    if (new Date() > expiresAt) {
      logger.warn('OAuth state expired', {
        state: state.substring(0, 10) + '...',
        expiresAt,
        now: new Date(),
      });
      // Clean up expired code_verifier from keystore — abandoned attempts
      // must not leave PKCE verifiers behind.
      await this.secureStorage.deletePassword(KEYCHAIN_SERVICE, state);
      return null;
    }

    // Retrieve PKCE code_verifier from platform keystore
    const codeVerifier = await this.secureStorage.getPassword(
      KEYCHAIN_SERVICE,
      state
    );

    return {
      ...stateData,
      code_verifier: codeVerifier || undefined,
      expires_at: expiresAt,
      initiated_at: initiatedAt,
    };
  }

  /**
   * Drop an in-flight OAuth state record from both the settings store and
   * the keychain. Called from the success path of `handleCallback` after
   * the auth code has been exchanged.
   */
  async delete(state: string): Promise<void> {
    await this.settingsService.deleteSetting(settingsKeyFor(state));
    await this.secureStorage.deletePassword(KEYCHAIN_SERVICE, state);
  }
}
