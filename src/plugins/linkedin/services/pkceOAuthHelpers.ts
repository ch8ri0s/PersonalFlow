// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * PKCE OAuth Helper Functions (RFC 8252 loopback flow)
 *
 * Shared by `LinkedInService` (extension connector identity) and
 * `../dma/LinkedInDmaService` (DMA identity). Extracted to remove the
 * copied OAuth/PKCE plumbing between the two — behaviour is parameterized
 * by the endpoint config, the settings key prefix for state storage, and
 * log/error labels, so the two OAuth identities stay fully independent at
 * runtime (separate state keys, scopes, and keychain entries).
 */
import * as crypto from 'node:crypto';
import { logger } from '../../../utils/logger';
import type { PluginContext } from '../../core/types';
import type { OAuthTokens } from './LinkedInApiHelpers';

/** Endpoint slice both OAuthConfig and DmaOAuthConfig structurally satisfy. */
export interface PkceOAuthEndpointConfig {
  client_id: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

/** OAuth state persisted in settings while the browser round-trip runs. */
export interface StoredOAuthState {
  integration_id: string;
  code_verifier?: string;
  initiated_at: Date;
  expires_at: Date;
}

/**
 * Disconnect wins over an in-flight RFC 8252 callback. Same wording as
 * Gmail's cancelled-attempt error so a late browser redirect cannot be
 * distinguished from an expired state (and cannot restore the grant).
 */
export const OAUTH_ATTEMPT_CANCELLED = 'Invalid or expired OAuth state';

export function assertNotDisconnectedIntegration(entity: {
  properties?: { status?: unknown } | null;
}): void {
  if (entity.properties?.status === 'disconnected') {
    throw new Error(OAUTH_ATTEMPT_CANCELLED);
  }
}

type SettingsService = PluginContext['settingsService'];

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateCodeVerifier(): string {
  return crypto.randomBytes(64).toString('base64url');
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function buildPkceAuthUrl(
  config: PkceOAuthEndpointConfig,
  state: string,
  codeChallenge: string
): string {
  return `${config.auth_url}?${new URLSearchParams({
    response_type: 'code',
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    state,
    scope: config.scopes.join(' '),
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString()}`;
}

export async function storeOAuthStateSetting(
  settingsService: SettingsService,
  keyPrefix: string,
  state: string,
  data: StoredOAuthState
): Promise<void> {
  await settingsService.setSetting({
    key: `${keyPrefix}${state}`,
    value: data,
  });
}

export async function retrieveOAuthStateSetting(
  settingsService: SettingsService,
  keyPrefix: string,
  state: string
): Promise<StoredOAuthState | null> {
  const result = await settingsService.getSetting(`${keyPrefix}${state}`);
  if (!result.success || !result.data) return null;
  const stateData = result.data as StoredOAuthState;
  if (new Date() > new Date(stateData.expires_at)) return null;
  return stateData;
}

export async function deleteOAuthStateSetting(
  settingsService: SettingsService,
  keyPrefix: string,
  state: string
): Promise<void> {
  await settingsService.deleteSetting(`${keyPrefix}${state}`);
}

export async function exchangePkceCodeForTokens(options: {
  code: string;
  config: PkceOAuthEndpointConfig;
  code_verifier?: string;
  /** e.g. 'Token exchange failed' / 'DMA token exchange failed' */
  error_prefix: string;
}): Promise<OAuthTokens> {
  const { code, config, code_verifier, error_prefix } = options;
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
  });

  if (code_verifier) {
    params.append('code_verifier', code_verifier);
  } else {
    throw new Error('PKCE code_verifier is required (RFC 8252)');
  }

  const response = await fetch(config.token_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`${error_prefix}: ${error}`);
  }

  const tokens = await response.json();

  return {
    access_token: tokens.access_token,
    token_type: 'Bearer',
    expires_in: tokens.expires_in || 5184000,
    expires_at: new Date(Date.now() + (tokens.expires_in || 5184000) * 1000),
    scope: tokens.scope,
    // OIDC: present only for the identity flow, which requests the `openid`
    // scope. The DMA grant requests `r_dma_portability_3rd_party` only, so
    // LinkedIn returns no id_token there and this stays `undefined` —
    // JSON.stringify drops the key, making this byte-neutral for the DMA
    // keychain payload. Without it the identity flow's id_token claim check
    // is inert, because this mapping is field-by-field.
    id_token: tokens.id_token,
  };
}

export interface PkceLoopbackFlowOptions {
  ctx: Pick<PluginContext, 'oauth' | 'electron' | 'settingsService'>;
  config: PkceOAuthEndpointConfig;
  integration_id: string;
  /** Settings key prefix for OAuth state, e.g. 'oauth_state_' / 'dma_oauth_state_'. */
  state_key_prefix: string;
  /** Log label for callback errors, e.g. 'OAuth callback error:'. */
  callback_error_label: string;
  /** Info log line once the browser is opened. */
  open_log_message: string;
  onCallback: (code: string, state: string) => Promise<unknown>;
}

/**
 * Run the RFC 8252 PKCE loopback flow: generate state + verifier +
 * challenge, persist the OAuth state, start the loopback server, register
 * the callback, and open the authorization URL in the system browser.
 */
export async function runPkceLoopbackFlow(
  options: PkceLoopbackFlowOptions
): Promise<{ auth_url: string; state: string }> {
  const { ctx, config, integration_id, state_key_prefix } = options;

  const state = generateSecureToken();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  await storeOAuthStateSetting(ctx.settingsService, state_key_prefix, state, {
    integration_id,
    code_verifier: codeVerifier,
    initiated_at: new Date(),
    expires_at: new Date(Date.now() + 10 * 60 * 1000),
  });

  const redirectUri = await ctx.oauth.startLoopbackServer({
    port: 0,
    host: '127.0.0.1',
  });

  ctx.oauth.registerCallback(state, async (callbackData) => {
    if (callbackData.error) {
      logger.error(options.callback_error_label, {
        error: callbackData.error,
        description: callbackData.error_description,
      });
      return;
    }
    await options.onCallback(callbackData.code, callbackData.state);
  });

  const rfc8252Config = { ...config, redirect_uri: redirectUri };
  const authUrl = buildPkceAuthUrl(rfc8252Config, state, codeChallenge);
  await ctx.electron.openExternalUrl(authUrl);
  logger.info(options.open_log_message, {
    authUrl: authUrl.substring(0, 100) + '...',
    redirectUri,
  });

  return { auth_url: authUrl, state };
}
