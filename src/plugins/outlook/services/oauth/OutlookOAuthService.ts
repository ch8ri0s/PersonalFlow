// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook (Microsoft 365) OAuth service — Story 54.1, connection only.
 *
 * RFC 8252 authorization-code + PKCE (S256) loopback flow against the
 * Microsoft identity platform as a PUBLIC client: no secret is ever sent.
 * Everything host-side arrives through `PluginContext` — the loopback server
 * and callback registry (`ctx.oauth`), the system browser
 * (`ctx.electron.openExternalUrl`), the keychain (`ctx.secureStorage`), the
 * env-backed credentials (`ctx.secureConfig`) and the KG (`ctx.entityService`).
 *
 * The flow finishes entirely in the main process: `startOAuthFlow` returns as
 * soon as the browser opens; the loopback callback exchanges the code, stores
 * the tokens, resolves the account via Graph `/me`, flips the Integration
 * entity to `connected`, and only then notifies `onOAuthCompleted` listeners
 * (the plugin forwards that to the renderer as `outlook:oauth:completed`).
 *
 * Epic-62 activation consent (Story 54.1, owner decision 3): starting a flow
 * and every Graph token acquisition consult the injected `consentGate` FIRST,
 * before any entity write, loopback server or browser — a refusal carries
 * `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` on the `ServiceResult.code`.
 *
 * No sync here: contact folders / delta land in Story 54.2.
 */
import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { PluginContext } from '../../../core/types';
import type { ActivationConsentGate } from '../../../core/activationConsent';
import {
  generateCodeChallenge,
  generateCodeVerifier,
  generateSecureToken,
} from '../../../oauth-core/pkce';
import { exchangeCodeForTokens } from '../../../oauth-core/oauthHttp';
import { isAccessTokenExpiring } from '../../../oauth-core/tokenExpiry';
import { OAuthTokenStore } from '../../../oauth-core/OAuthTokenStore';
import { OAuthTokenProvider } from '../../../oauth-core/OAuthTokenProvider';
import type { OAuthTokens } from '../../../oauth-core/types';
import {
  OUTLOOK_NOT_CONFIGURED_ERROR,
  OUTLOOK_OAUTH_KEYCHAIN_SERVICE,
  OUTLOOK_OAUTH_SCOPES,
  buildOutlookAuthUrl,
  buildOutlookOAuthConfig,
  buildOutlookOAuthProfile,
  getOutlookUserInfo,
  resolveOutlookTenant,
} from './outlookOAuthHelpers';
import {
  OUTLOOK_OAUTH_STATE_TTL_MS,
  OutlookOAuthStateStore,
} from './OutlookOAuthStateStore';
import {
  getOutlookIntegration,
  markConnected,
  markDisconnected,
  resolveIntegrationEntity,
  type OutlookIntegrationEntity,
} from './outlookOAuthEntities';
import {
  markAttemptFailedQuietly,
  rollbackStoredTokens,
} from './outlookOAuthRollback';
import type { OutlookOAuthCompletion } from './outlookOAuthTypes';

/**
 * Host capabilities the service needs — a strict subset of PluginContext —
 * plus the `outlook` activation-consent gate built by the plugin.
 */
export type OutlookOAuthServiceDeps = Pick<
  PluginContext,
  'entityService' | 'secureStorage' | 'secureConfig' | 'oauth' | 'electron'
> & {
  consentGate: ActivationConsentGate;
};

export interface OutlookOAuthStartData {
  auth_url: string;
  state: string;
  integration_id: string;
}

type CompletionListener = (data: OutlookOAuthCompletion) => void;

/** The host's error when its single loopback slot is already taken. */
const LOOPBACK_BUSY_MESSAGE = 'Loopback server already running';

/**
 * How long the host keeps a loopback server alive before auto-stopping it —
 * `OAuthRedirectHandler.startLoopbackServer`'s default `timeout` (300000 ms;
 * Outlook passes none). Past this, a busy slot can no longer be ours.
 */
const HOST_LOOPBACK_TIMEOUT_MS = 5 * 60 * 1000;

/** What the user sees when another flow holds the loopback slot. */
export const OUTLOOK_SIGN_IN_BUSY_ERROR =
  'Another sign-in is already in progress. Finish it in your browser, or wait a few minutes and try again.';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function shortId(id: string): string {
  return id.substring(0, 8) + '...';
}

/**
 * The keychain blob is exactly `{access_token, refresh_token, expires_at,
 * scope}` — no id_token, no token_type/expires_in bookkeeping. (oauth-core's
 * refresh path later rewrites it with its normalized shape; every reader
 * only relies on these four fields.)
 */
function toStoredBlob(tokens: OAuthTokens): OAuthTokens {
  const blob = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: tokens.expires_at,
    scope: tokens.scope,
  };
  return blob as OAuthTokens;
}

export class OutlookOAuthService {
  private readonly stateStore = new OutlookOAuthStateStore();
  private readonly tokenStore: OAuthTokenStore;
  private readonly listeners = new Set<CompletionListener>();
  /** Per-state abandon timers — an attempt with no callback is cleaned up at TTL. */
  private readonly abandonTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  /** When this service last started the loopback; null once it stopped it. */
  private loopbackStartedAt: number | null = null;
  private tokenProvider: {
    tenant: string;
    provider: OAuthTokenProvider;
  } | null = null;

  constructor(private readonly deps: OutlookOAuthServiceDeps) {
    this.tokenStore = new OAuthTokenStore(
      deps.secureStorage,
      OUTLOOK_OAUTH_KEYCHAIN_SERVICE
    );
  }

  /** Subscribe to successful loopback completions; returns an unsubscribe. */
  onOAuthCompleted(listener: CompletionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** The Outlook Integration entity, or null. */
  getIntegration(): Promise<OutlookIntegrationEntity | null> {
    return getOutlookIntegration(this.deps.entityService);
  }

  /** True when the Microsoft public-client id is configured (non-empty). */
  async isConfigured(): Promise<boolean> {
    try {
      return Boolean(await this.resolveClientId());
    } catch (error) {
      logger.warn('Outlook client id lookup failed', {
        error: describeError(error),
      });
      return false;
    }
  }

  /**
   * Start the loopback PKCE flow. Resolves once the system browser is open;
   * the account is only `connected` after the callback succeeds.
   */
  async startOAuthFlow(): Promise<ServiceResult<OutlookOAuthStartData>> {
    // Consent first — a refusal precedes every side effect (entity write,
    // loopback server, browser).
    const refusal = await this.deps.consentGate();
    if (refusal) {
      logger.warn('Outlook OAuth start refused by the consent gate', {
        code: refusal.code,
      });
      return { success: false, code: refusal.code, error: refusal.error };
    }

    const { oauth } = this.deps;
    let startedLoopback = false;
    let state: string | null = null;
    try {
      // Fail fast: no entity, no loopback, no browser when unconfigured.
      const clientId = await this.resolveClientId();
      if (!clientId) {
        return { success: false, error: OUTLOOK_NOT_CONFIGURED_ERROR };
      }
      const tenant = await this.resolveTenant();

      // Loopback first: when another flow (e.g. Gmail) holds the single slot,
      // this throws before anything is recorded — and the busy server is
      // never stopped, because it is not ours.
      const redirectUri = await this.acquireLoopback();
      startedLoopback = true;

      const { integration, wasConnected } = await resolveIntegrationEntity(
        this.deps.entityService,
        { scopes: OUTLOOK_OAUTH_SCOPES, tenant }
      );

      state = generateSecureToken();
      const codeVerifier = generateCodeVerifier();
      const codeChallenge = await generateCodeChallenge(codeVerifier);
      this.stateStore.store(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        redirect_uri: redirectUri,
        tenant,
        was_connected: wasConnected,
      });
      const flowState = state;
      oauth.registerCallback(flowState, (data) =>
        this.onLoopbackCallback(flowState, data)
      );
      this.scheduleAbandonCleanup(flowState);

      const authUrl = buildOutlookAuthUrl(
        buildOutlookOAuthConfig({
          client_id: clientId,
          tenant,
          redirect_uri: redirectUri,
        }),
        flowState,
        codeChallenge
      );

      // RFC 8252 §8.12: system browser, never an embedded webview.
      try {
        await this.deps.electron.openExternalUrl(authUrl);
      } catch (browserError) {
        logger.error('Failed to open Outlook OAuth URL in browser', {
          error: describeError(browserError),
        });
        throw new Error(
          'Failed to open the Microsoft sign-in page in your browser. ' +
            'Please ensure you have a default browser configured.'
        );
      }

      logger.info('Outlook OAuth URL opened in system browser (RFC 8252)', {
        integration_id: shortId(integration.id),
        tenant,
      });
      return {
        success: true,
        data: {
          auth_url: authUrl,
          state: flowState,
          integration_id: integration.id,
        },
      };
    } catch (error) {
      if (state) this.abandonAttempt(state);
      if (startedLoopback) this.stopOwnLoopback();
      const message = describeError(error);
      logger.error('Outlook OAuth flow start error', { error: message });
      return {
        success: false,
        error: message.includes(LOOPBACK_BUSY_MESSAGE)
          ? OUTLOOK_SIGN_IN_BUSY_ERROR
          : message || 'Failed to start Outlook OAuth flow',
      };
    }
  }

  /**
   * Complete an attempt: exchange the code (PKCE verifier, no secret), store
   * the tokens, resolve `/me`, mark the entity `connected`. A first-time
   * failure leaves no tokens and marks `error`. A reconnect failure restores
   * the previous grant and leaves the account connected.
   */
  async handleCallback(
    code: string,
    state: string
  ): Promise<ServiceResult<{ email: string; integration_id: string }>> {
    const attempt = this.stateStore.retrieve(state);
    this.forgetAttempt(state);
    if (!attempt) {
      logger.warn('Outlook OAuth callback with unknown or expired state');
      return { success: false, error: 'Invalid or expired OAuth state' };
    }

    // Consent may have been revoked while the browser tab was open: no code
    // exchange, no tokens, no `/me` without it.
    const refusal = await this.deps.consentGate();
    if (refusal) {
      logger.warn('Outlook OAuth callback refused by the consent gate', {
        code: refusal.code,
      });
      await markAttemptFailedQuietly(this.deps.entityService, attempt);
      return { success: false, code: refusal.code, error: refusal.error };
    }

    const integrationId = attempt.integration_id;
    let tokensStored = false;
    let previousTokens: OAuthTokens | null = null;
    try {
      const clientId = await this.resolveClientId();
      if (!clientId) throw new Error(OUTLOOK_NOT_CONFIGURED_ERROR);
      const config = buildOutlookOAuthConfig({
        client_id: clientId,
        tenant: attempt.tenant,
        redirect_uri: attempt.redirect_uri,
      });

      const tokens = await exchangeCodeForTokens(
        code,
        config,
        attempt.code_verifier
      );
      // Resolve the account BEFORE touching the keychain: on a reconnect the
      // blob still holds the working grant, and a failed `/me` must not
      // overwrite (then delete) it.
      const user = await getOutlookUserInfo(tokens.access_token);
      // Snapshot the working grant so a failed `markConnected` can put it
      // back. `store` overwrites the blob; deleting the new one would drop
      // both grants and leave a `connected` entity with an empty keychain.
      if (attempt.was_connected) {
        previousTokens = await this.tokenStore.get(integrationId);
      }
      await this.tokenStore.store(integrationId, toStoredBlob(tokens));
      tokensStored = true;

      await markConnected(this.deps.entityService, integrationId, {
        user,
        scopes: OUTLOOK_OAUTH_SCOPES,
        tenant: attempt.tenant,
      });

      logger.info('Outlook account connected', {
        integration_id: shortId(integrationId),
      });
      return {
        success: true,
        data: { email: user.email, integration_id: integrationId },
      };
    } catch (error) {
      logger.error('Outlook OAuth callback error', {
        error: describeError(error),
      });
      if (tokensStored) {
        await rollbackStoredTokens(
          this.tokenStore,
          integrationId,
          previousTokens
        );
      }
      await markAttemptFailedQuietly(this.deps.entityService, attempt);
      return {
        success: false,
        error: describeError(error) || 'Outlook OAuth callback failed',
      };
    }
  }

  /**
   * Valid access token (single-flight refresh via oauth-core). Consent-gated:
   * a refusal returns its code without touching the keychain or `/token`.
   */
  async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    const refusal = await this.deps.consentGate();
    if (refusal) {
      return { success: false, code: refusal.code, error: refusal.error };
    }
    const provider = await this.getTokenProvider();
    return provider.getValidAccessToken(integration_id);
  }

  /** True when the keychain blob exists and still holds a usable token. */
  async hasStoredCredentials(integration_id: string): Promise<boolean> {
    try {
      const tokens = await this.tokenStore.get(integration_id);
      return !!tokens && (!!tokens.access_token || !!tokens.refresh_token);
    } catch (error) {
      logger.error('Outlook credential presence check error', {
        error: describeError(error),
      });
      return false;
    }
  }

  /**
   * True when a request could be authorized right now without user
   * interaction: a fresh access token, or a refresh token to mint one. Makes
   * no network call (status polls must stay offline-safe).
   */
  async isAuthenticated(integration_id: string): Promise<boolean> {
    try {
      const tokens = await this.tokenStore.get(integration_id);
      if (!tokens) return false;
      if (tokens.refresh_token) return true;
      return (
        !!tokens.access_token &&
        !!tokens.expires_at &&
        !isAccessTokenExpiring(tokens.expires_at)
      );
    } catch (error) {
      logger.error('Outlook authentication check error', {
        error: describeError(error),
      });
      return false;
    }
  }

  /**
   * The keychain blob vanished (keychain reset, manual removal) while the
   * entity may still say `connected`: flip it to `disconnected` so the UI
   * prompts a reconnect. Never throws.
   */
  async reconcileMissingCredentials(integration_id: string): Promise<void> {
    try {
      await markDisconnected(this.deps.entityService, integration_id);
      logger.warn('Outlook credentials missing — integration disconnected', {
        integration_id: shortId(integration_id),
      });
    } catch (error) {
      logger.error('Failed to reconcile missing Outlook credentials', {
        error: describeError(error),
      });
    }
  }

  /**
   * Disconnect: cancel any in-flight OAuth for this account, delete the
   * keychain blob, mark the entity `disconnected`.
   *
   * In-flight attempts must die here. After a reconnect starts, the entity
   * stays `connected` (so Disconnect is still offered). Completing the
   * already-open Microsoft tab after Disconnect would otherwise write a new
   * grant and flip the entity back to `connected`.
   *
   * There is deliberately no network revoke call. The Microsoft identity
   * platform exposes no per-token revocation endpoint for a public-client
   * authorization-code grant; the only server-side lever
   * (`revokeSignInSessions`) signs the user out of every app and device,
   * which is far beyond "disconnect PersonalFLOW". Dropping the local refresh
   * token is the revocation. Safe to call repeatedly.
   */
  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      this.abandonAttemptsFor(integration_id);
      await this.tokenStore.delete(integration_id);
      await markDisconnected(this.deps.entityService, integration_id);
      return { success: true };
    } catch (error) {
      logger.error('Outlook disconnect error', { error: describeError(error) });
      return {
        success: false,
        error: describeError(error) || 'Failed to disconnect Outlook',
      };
    }
  }

  /**
   * Release in-flight attempts and listeners (plugin unload). When one of our
   * own attempts was still live, the loopback server it started is ours, so
   * it is stopped too; an idle service never touches another flow's server.
   */
  dispose(): void {
    const heldLoopback = this.holdsLoopback();
    for (const state of this.stateStore.states()) {
      this.abandonAttempt(state);
    }
    if (heldLoopback) this.stopLoopbackQuietly();
    this.listeners.clear();
  }

  // --- private -----------------------------------------------------------

  /**
   * Start the host loopback server. When the single slot is busy AND this
   * service still owns it (see `holdsLoopback`), the busy server is a stale
   * attempt's (a browser tab closed without answering): abandon it, stop the
   * server it started, and retry once — instead of locking the user out until
   * the host's auto-stop. Any other busy slot belongs to another flow and is
   * left untouched (the busy error propagates).
   */
  private async acquireLoopback(): Promise<string> {
    const { oauth } = this.deps;
    const config = { port: 0, host: '127.0.0.1' };
    try {
      return this.markLoopbackStarted(await oauth.startLoopbackServer(config));
    } catch (error) {
      if (
        !describeError(error).includes(LOOPBACK_BUSY_MESSAGE) ||
        !this.holdsLoopback()
      ) {
        throw error;
      }
      logger.info('Releasing a stale Outlook OAuth attempt before retrying');
      for (const state of this.stateStore.states()) {
        this.abandonAttempt(state);
      }
      this.stopOwnLoopback();
      return this.markLoopbackStarted(await oauth.startLoopbackServer(config));
    }
  }

  private markLoopbackStarted(redirectUri: string): string {
    this.loopbackStartedAt = Date.now();
    return redirectUri;
  }

  /**
   * True only while the running server can still be the one THIS service
   * started: a live attempt exists AND the host's auto-stop has not fired
   * yet. After the host's timeout another flow may hold the slot.
   */
  private holdsLoopback(): boolean {
    return (
      this.loopbackStartedAt !== null &&
      Date.now() - this.loopbackStartedAt < HOST_LOOPBACK_TIMEOUT_MS &&
      this.stateStore.liveStates().length > 0
    );
  }

  /** Stop a server this service started, and forget that it did. */
  private stopOwnLoopback(): void {
    this.loopbackStartedAt = null;
    this.deps.oauth.stopLoopbackServer();
  }

  private stopLoopbackQuietly(): void {
    try {
      this.stopOwnLoopback();
    } catch (error) {
      logger.warn('Failed to stop the Outlook loopback server', {
        error: describeError(error),
      });
    }
  }

  /**
   * Loopback callback. A denial or failure throws so the host serves its
   * "Authorization Failed" page; in that case the host keeps the callback and
   * server, so they are released here first.
   */
  private async onLoopbackCallback(
    state: string,
    data: { code: string; state: string; error?: string }
  ): Promise<void> {
    if (data.error || !data.code) {
      const attempt = this.stateStore.retrieve(state);
      this.forgetAttempt(state);
      logger.warn('Outlook OAuth was not granted', {
        error: data.error ?? 'missing_code',
      });
      if (attempt) {
        await markAttemptFailedQuietly(this.deps.entityService, attempt);
      }
      this.releaseLoopback(state);
      throw new Error(
        `Outlook authorization was not completed (${data.error ?? 'missing_code'})`
      );
    }

    const result = await this.handleCallback(data.code, state);
    if (!result.success || !result.data) {
      this.releaseLoopback(state);
      throw new Error(result.error || 'Outlook OAuth callback failed');
    }
    this.emitCompleted({
      integration_id: result.data.integration_id,
      email: result.data.email,
      oauth_state: state,
    });
  }

  private emitCompleted(data: OutlookOAuthCompletion): void {
    for (const listener of this.listeners) {
      try {
        listener(data);
      } catch (error) {
        logger.warn('Outlook onOAuthCompleted listener threw', {
          error: describeError(error),
        });
      }
    }
  }

  /** Drop the state entry and its abandon timer (the callback stays registered). */
  private forgetAttempt(state: string): void {
    this.stateStore.delete(state);
    const timer = this.abandonTimers.get(state);
    if (timer) clearTimeout(timer);
    this.abandonTimers.delete(state);
  }

  /** Forget the attempt AND unregister its host callback. */
  private abandonAttempt(state: string): void {
    this.forgetAttempt(state);
    this.deps.oauth.unregisterCallback(state);
  }

  /** Called from inside our own callback, so the running server is ours. */
  private releaseLoopback(state: string): void {
    this.deps.oauth.unregisterCallback(state);
    this.stopOwnLoopback();
  }

  /**
   * A browser that is closed without answering never calls back. The host
   * auto-stops the loopback server after 5 minutes but keeps the callback, so
   * unregister it here once the attempt's TTL has elapsed.
   */
  private scheduleAbandonCleanup(state: string): void {
    const timer = setTimeout(() => {
      this.abandonAttempt(state);
      logger.info('Outlook OAuth attempt abandoned (no callback)');
    }, OUTLOOK_OAUTH_STATE_TTL_MS);
    timer.unref?.();
    this.abandonTimers.set(state, timer);
  }

  private async resolveClientId(): Promise<string | undefined> {
    const clientId = await this.deps.secureConfig.getOAuthCredential(
      'microsoft',
      'client_id'
    );
    return clientId?.trim() || undefined;
  }

  private async resolveTenant(): Promise<string> {
    return resolveOutlookTenant(
      await this.deps.secureConfig.getOAuthCredential('microsoft', 'tenant')
    );
  }

  /** One provider per tenant (the tenant is process-constant in practice). */
  private async getTokenProvider(): Promise<OAuthTokenProvider> {
    const tenant = await this.resolveTenant();
    if (this.tokenProvider?.tenant === tenant) {
      return this.tokenProvider.provider;
    }
    const provider = new OAuthTokenProvider({
      tokenStore: this.tokenStore,
      profile: buildOutlookOAuthProfile(tenant),
      getClientCredentials: async () => ({
        client_id: await this.resolveClientId(),
      }),
      onCredentialsMissing: (id) => this.reconcileMissingCredentials(id),
    });
    this.tokenProvider = { tenant, provider };
    return provider;
  }

  /**
   * Drop every in-flight attempt for this integration so a later loopback
   * callback cannot store tokens after Disconnect. Stops the loopback only
   * when this service started it and no other live attempt remains.
   */
  private abandonAttemptsFor(integration_id: string): void {
    const heldLoopback = this.holdsLoopback();
    for (const state of this.stateStore.states()) {
      const attempt = this.stateStore.retrieve(state);
      if (!attempt || attempt.integration_id === integration_id) {
        this.abandonAttempt(state);
      }
    }
    if (heldLoopback && !this.holdsLoopback()) {
      this.stopLoopbackQuietly();
    }
  }
}
