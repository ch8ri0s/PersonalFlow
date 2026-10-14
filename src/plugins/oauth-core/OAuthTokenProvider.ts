// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — provider-agnostic access-token provider with single-flight
 * refresh.
 *
 * Given a stored token blob (via {@link OAuthTokenStore}) this returns a valid
 * access token, transparently refreshing when the token is at/inside the
 * shared expiry buffer. Concurrent calls for the same integration share ONE
 * in-flight refresh so a calendar sync and a Gmail scan hitting an expired
 * token at the same instant cannot double-refresh and race the keychain write
 * — the bug the calendar plugin's hand-rolled token adapter had.
 *
 * This is the seam the Calendar plugin consumes instead of duplicating the
 * refresh dance; the Gmail plugin keeps its own stateful OAuth service (which
 * has the same single-flight guarantee) but now shares the underlying HTTP,
 * expiry, and keychain primitives.
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { OAuthTokenStore } from './OAuthTokenStore';
import type {
  OAuthClientCredentials,
  OAuthEndpointConfig,
  OAuthProviderProfile,
} from './types';
import { isAccessTokenExpiring } from './tokenExpiry';
import { performTokenRefresh } from './oauthHttp';

export interface OAuthTokenProviderDeps {
  /** Keychain-bound token store for this provider's blob. */
  tokenStore: OAuthTokenStore;
  /** Static provider description (endpoints, scopes, secret policy). */
  profile: OAuthProviderProfile;
  /**
   * Resolve the OAuth client credentials (client_id/client_secret) needed for
   * the refresh grant. Typically reads env / secure config. Returning null (or
   * a credential set without a client_id) makes refresh fail with a clear
   * "not configured" error rather than a malformed request.
   */
  getClientCredentials: () => Promise<OAuthClientCredentials | null>;
  /**
   * Optional hook invoked when the keychain blob is missing entirely — lets
   * the caller reconcile a stale `status:'connected'` entity so the UI prompts
   * a reconnect instead of retrying forever.
   */
  onCredentialsMissing?: (integrationId: string) => Promise<void>;
}

export class OAuthTokenProvider {
  private readonly refreshInFlight = new Map<
    string,
    Promise<ServiceResult<string>>
  >();

  constructor(private readonly deps: OAuthTokenProviderDeps) {}

  /**
   * Return a valid access token for `integration_id`, refreshing if the stored
   * token is at/inside the shared expiry buffer. Concurrent callers for the
   * same integration await one shared refresh.
   */
  async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    try {
      const tokens = await this.deps.tokenStore.get(integration_id);
      if (!tokens) {
        await this.deps.onCredentialsMissing?.(integration_id);
        return {
          success: false,
          error: 'No OAuth credentials found. Reconnect the account.',
        };
      }

      // Refresh when at/inside the buffer, or when there's no expiry stamp but
      // a refresh_token is available to mint a fresh one.
      const needsRefresh = tokens.expires_at
        ? isAccessTokenExpiring(tokens.expires_at)
        : !!tokens.refresh_token;

      if (!needsRefresh) {
        return { success: true, data: tokens.access_token };
      }

      if (!tokens.refresh_token) {
        return {
          success: false,
          error: 'Access token expired and no refresh token. Reconnect.',
        };
      }

      let refresh = this.refreshInFlight.get(integration_id);
      if (!refresh) {
        refresh = this.refreshOnce(
          integration_id,
          tokens.refresh_token
        ).finally(() => this.refreshInFlight.delete(integration_id));
        this.refreshInFlight.set(integration_id, refresh);
      }
      return await refresh;
    } catch (error) {
      logger.error('OAuthTokenProvider.getValidAccessToken error', {
        provider: this.deps.profile.id,
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Token error',
      };
    }
  }

  private async refreshOnce(
    integration_id: string,
    refresh_token: string
  ): Promise<ServiceResult<string>> {
    const { profile, getClientCredentials, tokenStore } = this.deps;
    const creds = await getClientCredentials();
    if (!creds?.client_id) {
      return {
        success: false,
        error: `${profile.id} OAuth client is not configured.`,
      };
    }

    const config: OAuthEndpointConfig = {
      client_id: creds.client_id,
      client_secret: profile.usesClientSecret ? creds.client_secret : undefined,
      redirect_uri: '',
      scopes: [...profile.scopes],
      auth_url: profile.authUrl,
      token_url: profile.tokenUrl,
    };

    // Capture the write epoch before the network call. Gmail Disconnect
    // (and a Calendar reconnect) bump it on the shared keychain service;
    // a late persist must not restore or overwrite that grant.
    const generation = tokenStore.currentGeneration(integration_id);
    const refreshed = await performTokenRefresh(refresh_token, config);
    const persisted = await tokenStore.storeIfGeneration(
      integration_id,
      refreshed,
      generation
    );
    if (!persisted) {
      return {
        success: false,
        error:
          'OAuth credentials changed during refresh. Reconnect the account.',
      };
    }
    return { success: true, data: refreshed.access_token };
  }
}
