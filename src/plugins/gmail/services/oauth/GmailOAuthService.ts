// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth Service — stateful sub-service extracted from GmailService.
 *
 * Phase B of the GmailService god-class split. Owns every OAuth concern that
 * touches instance state — the redirect handler and the single-flight
 * `refreshPromise` map that deduplicates concurrent token refreshes.
 * {@link GmailService} now keeps a single instance of this class and delegates
 * its OAuth surface verbatim, so the public API is byte identical with the
 * pre-split version.
 *
 * Self-contained internals live in siblings the class delegates to:
 *   - Pure helpers (PKCE, auth-URL build, token-exchange POST, userinfo
 *     fetch, token-refresh HTTP, config builder) in `./gmailOAuthHelpers`.
 *   - Keychain-bound token serialization in `./GmailOAuthTokenStore`.
 *   - Integration/consent entity provisioning + Google revocation in
 *     `./gmailOAuthEntities`.
 *   - In-flight OAuth state in `./GmailOAuthStateStore`.
 *   - Loopback outcome listeners in `./gmailOAuthEvents`.
 * Shared OAuth types still live in `./gmailOAuthTypes` and are re-exported
 * from `GmailService.ts` for any caller that imported them from the original
 * location.
 */

import { logger } from '../../../../utils/logger.js';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { EntityService } from '../../../../services/kg/EntityService.types';
import type { SettingsService } from '../../../../services/kg/SettingsService';
import type { SecureStorage } from '../../../core/types';
import { OAuthRedirectHandler } from '../../../../electron/oauth/OAuthRedirectHandler.js';
import type { OAuthCallbackData } from '../../../../electron/oauth/OAuthRedirectHandler.js';
import {
  assertGmailClientIdConfigured,
  buildAuthUrl,
  buildGmailOAuthConfig,
  exchangeCodeForTokens,
  generateCodeChallenge,
  generateCodeVerifier,
  generateSecureToken,
  getGmailUserInfo,
  isAccessTokenExpiring,
  performGmailTokenRefresh,
} from './gmailOAuthHelpers';
import type { OAuthTokens } from './gmailOAuthTypes';
import type { GmailConsentGate } from '../gmailConsentGate';
import { GmailOAuthStateStore } from './GmailOAuthStateStore';
import { GmailOAuthTokenStore } from './GmailOAuthTokenStore';
import {
  GmailOAuthEvents,
  type GmailOAuthCompletionListener,
  type GmailOAuthFailureListener,
} from './gmailOAuthEvents';
import { GmailOAuthAbandonTimers } from './gmailOAuthAbandonTimer';
import { openGmailAuthUrl } from './openGmailAuthUrl';
import {
  markIntegrationDisconnected,
  reconcileMissingCredentials,
  resolveGmailIntegrationEntity,
  revokeConsent,
  revokeGoogleToken,
} from './gmailOAuthEntities';
import {
  abandonLiveAttempt,
  assertAttemptLive,
  assertNotDisconnected,
  assertRefreshStillAllowed,
  commitGmailGrant,
  loadIntegration,
  releaseFailedAttempt,
  replaceLiveAttempt,
  type GmailGrantSafety,
  type GmailLoopbackAttempt,
} from './gmailOAuthGrantSafety';

export class GmailOAuthService {
  private readonly entityService: EntityService;
  private readonly secureStorage: SecureStorage;
  private readonly redirectHandler: OAuthRedirectHandler;
  private readonly oauthStateStore: GmailOAuthStateStore;
  private readonly tokenStore: GmailOAuthTokenStore;
  private readonly consentGate: GmailConsentGate;
  private readonly refreshPromise: Map<
    string,
    Promise<ServiceResult<OAuthTokens>>
  > = new Map();
  /** integration_id → in-flight OAuth `state` so Disconnect can cancel it. */
  private readonly liveStateByIntegration = new Map<string, string>();
  /** Disconnect / unload wins over a callback or refresh that is mid-flight. */
  private readonly cancelledIntegrations = new Set<string>();
  /**
   * DW-277 — `state` → timer that ends an attempt whose callback never came
   * (the Google tab was closed). Cleared by every other ending.
   */
  private readonly abandonTimers = new GmailOAuthAbandonTimers(() => ({
    safety: this.grantSafety(),
    events: this.events,
  }));

  /**
   * Loopback outcome listeners. The RFC 8252 flow finishes entirely in the
   * main process (the renderer never sees the OAuth `code`), so these are the
   * renderer's only signal; the Gmail plugin's IPC layer forwards them as
   * `gmail:oauth:completed` / `gmail:oauth:failed`.
   */
  private readonly events = new GmailOAuthEvents();

  /**
   * @param consentGate DW-158 — the `gmail` consent gate, consulted at the top
   *   of {@link handleCallback}. That method is the single choke point for
   *   both the `gmail:completeOAuth` IPC path and the RFC 8252 loopback
   *   callback registered in {@link startOAuthFlow}, so consent revoked
   *   between start and callback blocks the token exchange on either path.
   *   Deliberately NOT consulted by {@link refreshTokens}: the
   *   {@link GmailService} facade already gates refresh.
   */
  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    secureStorage: SecureStorage,
    consentGate: GmailConsentGate
  ) {
    if (!entityService)
      throw new Error('EntityService is required for GmailOAuthService');
    if (!settingsService)
      throw new Error('SettingsService is required for GmailOAuthService');
    if (!consentGate)
      throw new Error('GmailConsentGate is required for GmailOAuthService');

    this.entityService = entityService;
    this.secureStorage = secureStorage;
    this.redirectHandler = OAuthRedirectHandler.getInstance();
    this.oauthStateStore = new GmailOAuthStateStore(
      secureStorage,
      settingsService
    );
    this.tokenStore = new GmailOAuthTokenStore(secureStorage);
    this.consentGate = consentGate;
  }

  /**
   * Subscribe to successful OAuth completions driven by the loopback callback.
   * Returns an unsubscribe function. Fires only after the token exchange
   * succeeds and the Integration entity is marked `connected`.
   */
  onOAuthCompleted(listener: GmailOAuthCompletionListener): () => void {
    return this.events.onCompleted(listener);
  }

  /**
   * DW-201 — subscribe to loopback attempts that ended without a grant
   * (denied, consent refused, invalid state, exchange error). Fires after the
   * attempt is released. Its status is settled only while it was still the
   * live attempt; otherwise Disconnect or a newer attempt owns the status and
   * it is left untouched. Returns an unsubscribe.
   */
  onOAuthFailed(listener: GmailOAuthFailureListener): () => void {
    return this.events.onFailed(listener);
  }

  /**
   * Start OAuth flow for Gmail using Google Desktop app OAuth
   *
   * Google OAuth Requirements:
   * - Uses system browser via {@link openGmailAuthUrl} (RFC 8252 Section 8.12)
   * - Uses PKCE with S256 for additional security (RFC 8252 Section 8.1)
   * - Uses loopback redirect (http://127.0.0.1:PORT)
   * - Includes client_secret (required by Google Desktop app OAuth)
   * - Secure state parameter (RFC 8252 Section 5.3.5)
   *
   * @param credentials - OAuth credentials (client_id, client_secret, redirect_uri)
   */
  async startOAuthFlow(credentials?: {
    client_id?: string;
    client_secret?: string;
    redirect_uri?: string;
  }): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    // The host has ONE loopback slot. A busy error means another sign-in
    // (Outlook, or an earlier Gmail Connect) holds it, so only a server this
    // flow started is ours.
    let startedLoopback = false;
    let attempt: GmailLoopbackAttempt | undefined;
    try {
      // Get OAuth config for Gmail
      const config = buildGmailOAuthConfig(credentials);

      // Fail fast: no loopback, no entity, no browser when unconfigured.
      assertGmailClientIdConfigured(config);

      // DW-278 — loopback first (as Outlook does): a busy slot throws before
      // the Integration entity or any live attempt is touched, so an earlier
      // attempt still waiting for the user can complete.
      // RFC 8252 Section 8.3: Google does NOT support custom URI schemes —
      // MUST use http://127.0.0.1 with a dynamic port.
      const redirectUri = await this.redirectHandler.startLoopbackServer({
        port: 0,
        host: '127.0.0.1',
      });
      startedLoopback = true;

      // Generate secure state and PKCE (RFC 8252 Section 8.1)
      const state = generateSecureToken();
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = await generateCodeChallenge(codeVerifier);

      // Reuse existing Integration entity or create a new one
      const { integration, wasConnected } = await resolveGmailIntegrationEntity(
        this.entityService,
        this.secureStorage,
        config
      );

      // The slot was free, so any earlier attempt's server is gone and its
      // callback can never arrive: this attempt replaces it. From here on a
      // failure releases exactly this attempt (and settles the entity).
      // A replaced attempt already flipped a connected entity to `pending`:
      // carry its `wasConnected` so this one settles back to `connected`.
      const replaced = this.liveStateByIntegration.get(integration.id) ?? '';
      const carried = this.abandonTimers.attemptFor(replaced)?.wasConnected;
      const dropped = await replaceLiveAttempt(
        this.grantSafety(),
        integration.id,
        state
      );
      // DW-310 — the dropped attempt ends quietly so the renderer clears its
      // pending-consent marker instead of waiting forever.
      if (dropped) this.events.emitReplaced(integration.id, dropped);
      attempt = {
        integrationId: integration.id,
        state,
        wasConnected: wasConnected || carried === true,
      };
      const ownAttempt = attempt;

      // Store state in temporary Setting entity
      await this.oauthStateStore.store(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
      });

      // Register callback handler
      this.redirectHandler.registerCallback(state, (callbackData) =>
        this.onLoopbackCallback(ownAttempt, callbackData)
      );
      // DW-277 — no callback by the time the host closes the loopback window
      // (the Google tab was closed): end the attempt and tell the renderer.
      this.abandonTimers.arm(ownAttempt);

      // Update config with RFC 8252 compliant redirect URI
      const rfc8252Config = {
        ...config,
        redirect_uri: redirectUri,
      };

      // Update Integration entity with actual redirect_uri for token exchange
      await this.entityService.updateEntity(integration.id, {
        redirect_uri: redirectUri,
      });
      logger.debug('Integration entity updated with redirect_uri', {
        integration_id: integration.id.substring(0, 8) + '...',
        redirect_uri: redirectUri,
      });

      // Build OAuth URL with PKCE
      const authUrl = buildAuthUrl(rfc8252Config, state, codeChallenge);

      // RFC 8252 Section 8.12: Open in external browser (not embedded webview)
      await openGmailAuthUrl(authUrl, redirectUri);

      return {
        success: true,
        data: {
          auth_url: authUrl,
          state,
          integration_id: integration.id,
        },
      };
    } catch (error) {
      // DW-278 — release only this attempt (callback, timer, state record;
      // the entity settles only while it is still the live one). Never the
      // integration-keyed abandon: that would kill another live attempt.
      if (attempt) await releaseFailedAttempt(this.grantSafety(), attempt);
      // Clean up the loopback server only if this flow started it: stopping a
      // busy slot would kill another flow's in-flight sign-in.
      if (startedLoopback) this.redirectHandler.stopLoopbackServer();
      logger.error('Gmail OAuth flow start error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start Gmail OAuth flow',
      };
    }
  }

  /**
   * Handle OAuth callback.
   *
   * DW-158 — the injected consent gate is re-read here, before the
   * state lookup, token exchange, or keychain write. A refusal returns the
   * gate's exact code; the loopback handler then emits `onOAuthFailed`
   * with that code instead of a completion.
   */
  async handleCallback(
    code: string,
    state: string
  ): Promise<
    ServiceResult<{
      email: string;
      integration_id: string;
    }>
  > {
    const refusal = await this.consentGate();
    if (refusal) {
      logger.warn('Gmail OAuth callback refused by the consent gate', {
        code: refusal.code,
      });
      return { success: false, error: refusal.error, code: refusal.code };
    }

    try {
      logger.debug('OAuth callback started', {
        hasCode: !!code,
        hasState: !!state,
      });

      const stateData = await this.oauthStateStore.retrieve(state);
      if (!stateData) {
        throw new Error('Invalid or expired OAuth state');
      }
      const integrationId = stateData.integration_id;
      logger.debug('OAuth state retrieved', {
        integration_id: integrationId,
      });
      assertAttemptLive(this.grantSafety(), integrationId, state);

      const integration = await loadIntegration(
        this.entityService,
        integrationId
      );
      assertNotDisconnected(integration);

      const props = integration.properties;
      if (!props) {
        throw new Error('Integration entity has no properties');
      }
      const clientSecret = await this.secureStorage.getPassword(
        'personalflow-gmail-client-secret',
        integrationId
      );
      const config = buildGmailOAuthConfig({
        client_id: props.client_id,
        client_secret: clientSecret || undefined,
        redirect_uri: props.redirect_uri,
      });

      logger.debug('Exchanging code for tokens...');
      const tokens = await exchangeCodeForTokens(
        code,
        config,
        stateData.code_verifier
      );
      logger.debug('Tokens received from Google');

      // Resolve the account BEFORE touching the keychain: on a reconnect
      // the blob still holds the working grant, and a failed `/userinfo`
      // must not overwrite (then lose) it.
      logger.debug('Fetching user info from Google...');
      const userInfo = await getGmailUserInfo(tokens.access_token);
      logger.debug('User info received', { email: userInfo.email });

      assertAttemptLive(this.grantSafety(), integrationId, state);
      assertNotDisconnected(
        await loadIntegration(this.entityService, integrationId)
      );

      await commitGmailGrant(this.grantSafety(), {
        integrationId,
        state,
        tokens,
        userInfo,
        scopes: config.scopes,
      });

      return {
        success: true,
        data: {
          email: userInfo.email,
          integration_id: integrationId,
        },
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;

      logger.error('Gmail OAuth callback error:', {
        error: errorMessage,
        stack: errorStack,
        type: error instanceof Error ? error.constructor.name : typeof error,
      });

      return {
        success: false,
        error: errorMessage || 'OAuth callback failed',
      };
    }
  }

  /**
   * Refresh OAuth tokens.
   *
   * Concurrent callers for the same integration share one in-flight promise
   * so only a single Google refresh + keychain write runs. Without that,
   * the second writer loses the `storeIfGeneration` race and returns
   * "OAuth credentials changed during refresh" even though both refreshes
   * succeeded on the network.
   */
  async refreshTokens(
    integration_id: string
  ): Promise<ServiceResult<OAuthTokens>> {
    const inflight = this.refreshPromise.get(integration_id);
    if (inflight) return inflight;

    const promise = this.refreshTokensOnce(integration_id).finally(() => {
      this.refreshPromise.delete(integration_id);
    });
    this.refreshPromise.set(integration_id, promise);
    return promise;
  }

  private async refreshTokensOnce(
    integration_id: string
  ): Promise<ServiceResult<OAuthTokens>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get current tokens from keychain
      const currentTokens = await this.tokenStore.get(integration_id);
      if (!currentTokens) {
        // Keychain blob is gone but the entity may still be flagged
        // 'connected' — reconcile so the UI prompts a reconnect instead of
        // offering a Refresh that can never succeed.
        await reconcileMissingCredentials(this.entityService, integration_id);
        throw new Error('No tokens found in keychain');
      }

      if (!currentTokens.refresh_token) {
        throw new Error('No refresh token available');
      }

      // Retrieve client_id from integration entity and client_secret from keychain
      const props = integration.data.properties;
      if (!props) {
        throw new Error('Integration entity has no properties');
      }
      const clientSecret = await this.secureStorage.getPassword(
        'personalflow-gmail-client-secret',
        integration_id
      );
      const config = buildGmailOAuthConfig({
        client_id: props.client_id,
        client_secret: clientSecret || undefined,
      });

      // Capture the write epoch before the network call. Disconnect (and a
      // Calendar reconnect that shares this keychain blob) bump it; a late
      // persist must not restore or overwrite that grant — same contract as
      // OAuthTokenProvider.refreshOnce.
      const generation = this.tokenStore.currentGeneration(integration_id);
      const newTokens = await performGmailTokenRefresh(
        currentTokens.refresh_token,
        config
      );

      // Cancel flag covers Disconnect before keychain delete finishes;
      // storeIfGeneration covers a sibling wipe of the shared Google blob.
      assertRefreshStillAllowed(this.grantSafety(), integration_id);
      const persisted = await this.tokenStore.storeIfGeneration(
        integration_id,
        newTokens,
        generation
      );
      if (!persisted) {
        return {
          success: false,
          error:
            'OAuth credentials changed during refresh. Reconnect the account.',
        };
      }
      if (this.cancelledIntegrations.has(integration_id)) {
        await this.tokenStore.delete(integration_id);
        throw new Error('Invalid or expired OAuth state');
      }

      return {
        success: true,
        data: newTokens,
      };
    } catch (error) {
      logger.error('Token refresh error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Token refresh failed',
      };
    }
  }

  /**
   * Check if user is authenticated with valid tokens
   */
  async isAuthenticated(integration_id: string): Promise<boolean> {
    try {
      // Get tokens from keychain
      const tokens = await this.tokenStore.get(integration_id);
      if (!tokens) {
        return false;
      }

      // Check if tokens exist and are not expired
      if (!tokens.access_token) {
        return false;
      }

      if (tokens.expires_at) {
        // Treat a token inside the shared expiry buffer as already expired.
        return !isAccessTokenExpiring(tokens.expires_at);
      }

      // If no expiration date, assume valid
      return true;
    } catch (error) {
      logger.error('Token authentication check error:', error as Error);
      return false;
    }
  }

  /**
   * True when a usable OAuth credential exists in the keychain for this
   * integration — the blob is present and still carries an access or refresh
   * token. Unlike {@link isAuthenticated}, a near-expiry access token still
   * counts as connected because the refresh token can mint a new one. Used to
   * verify a stale `status:'connected'` entity flag against real keychain
   * state, so the UI does not advertise "connected" after the token vanishes.
   */
  async hasStoredCredentials(integration_id: string): Promise<boolean> {
    try {
      const tokens = await this.tokenStore.get(integration_id);
      return !!tokens && (!!tokens.access_token || !!tokens.refresh_token);
    } catch (error) {
      logger.error('Gmail credential presence check error:', error as Error);
      return false;
    }
  }

  /**
   * Disconnect Gmail integration
   */
  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      // Cancel any in-flight OAuth for this account first. Completing the
      // already-open Google tab after Disconnect would otherwise write a
      // new grant and flip the entity back to `connected`.
      await abandonLiveAttempt(this.grantSafety(), integration_id);

      // Revoke token at Google (best-effort, don't block disconnect)
      const tokens = await this.tokenStore.get(integration_id);
      await revokeGoogleToken(tokens);

      // Delete tokens from keychain
      await this.tokenStore.delete(integration_id);

      // Update integration status
      await markIntegrationDisconnected(this.entityService, integration_id);

      // Revoke consent
      await revokeConsent(this.entityService);

      return { success: true };
    } catch (error) {
      logger.error('Gmail disconnect error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to disconnect Gmail',
      };
    }
  }

  async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get tokens from keychain
      const tokens = await this.tokenStore.get(integration_id);
      if (!tokens) {
        // Keychain blob is gone but the entity may still be flagged
        // 'connected' — reconcile so status surfaces a reconnect prompt.
        await reconcileMissingCredentials(this.entityService, integration_id);
        throw new Error('No tokens found in keychain');
      }

      // Check if token needs refresh: at/inside the shared expiry buffer, or
      // no expiry info but a refresh_token is available to mint a new one.
      // The buffer mirrors isAuthenticated so a token with seconds left is
      // refreshed here instead of being handed to the API and 401ing mid-call.
      const needsRefresh = tokens.expires_at
        ? isAccessTokenExpiring(tokens.expires_at)
        : !!tokens.refresh_token;
      if (needsRefresh) {
        // refreshTokens single-flights concurrent callers for this id
        const refreshResult = await this.refreshTokens(integration_id);
        if (!refreshResult.success || !refreshResult.data) {
          throw new Error('Failed to refresh tokens');
        }
        return {
          success: true,
          data: refreshResult.data.access_token,
        };
      }

      return {
        success: true,
        data: tokens.access_token,
      };
    } catch (error) {
      logger.error('Get valid access token error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get access token',
      };
    }
  }

  // Private helper methods

  /**
   * Loopback callback (mirrors Outlook's `onLoopbackCallback`). A denial or
   * failure throws so the host serves its "Authorization Failed" page; the
   * host then keeps the callback and server, so they are released here first.
   * The callback is unregistered before any await: the host keeps it while
   * this request is in flight, and a duplicate GET (reload, re-send) must be
   * answered as an invalid state rather than race this exchange.
   */
  private async onLoopbackCallback(
    attempt: GmailLoopbackAttempt,
    data: OAuthCallbackData
  ): Promise<void> {
    this.redirectHandler.unregisterCallback(attempt.state);
    this.abandonTimers.clear(attempt.state);
    if (data.error || !data.code) {
      const reason = data.error ?? 'missing_code';
      logger.warn('Gmail OAuth was not granted', {
        error: reason,
        description: data.error_description,
      });
      return this.rejectAttempt(attempt, {
        error: `Gmail authorization was not completed (${reason})`,
      });
    }
    const result = await this.handleCallback(data.code, attempt.state);
    if (!result.success || !result.data) {
      return this.rejectAttempt(attempt, {
        error: result.error || 'Gmail OAuth callback failed',
        code: result.code,
      });
    }
    // The renderer never sees the loopback `code`, so this emit is the only
    // signal that authorization succeeded.
    this.events.emitCompleted({
      integration_id: result.data.integration_id,
      email: result.data.email,
      oauth_state: attempt.state,
    });
  }

  /** Release the attempt and our loopback server, signal the renderer, throw. */
  private async rejectAttempt(
    attempt: GmailLoopbackAttempt,
    failure: { error: string; code?: string | number }
  ): Promise<never> {
    await releaseFailedAttempt(this.grantSafety(), attempt);
    // Called from inside our own callback, so the running server is ours.
    this.redirectHandler.stopLoopbackServer();
    this.events.emitFailed({
      integration_id: attempt.integrationId,
      oauth_state: attempt.state,
      error: failure.error,
      ...(failure.code ? { code: String(failure.code) } : {}),
    });
    throw new Error(failure.error);
  }

  /** Plugin unload: no pending attempt may time out on a released service. */
  dispose(): void {
    this.abandonTimers.clearAll();
  }

  private grantSafety(): GmailGrantSafety {
    return {
      entityService: this.entityService,
      tokenStore: this.tokenStore,
      oauthStateStore: this.oauthStateStore,
      unregisterCallback: (state) =>
        this.redirectHandler.unregisterCallback(state),
      clearAbandonTimer: (state) => this.abandonTimers.clear(state),
      liveStateByIntegration: this.liveStateByIntegration,
      cancelledIntegrations: this.cancelledIntegrations,
    };
  }
}
