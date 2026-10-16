// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — OAuth 2.0 HTTP helpers (authorization URL, code exchange,
 * token refresh). Provider-agnostic: every function operates purely on an
 * {@link OAuthEndpointConfig}. Extracted from the Gmail OAuth helpers, whose
 * `buildAuthUrl` / `exchangeCodeForTokens` / `performGmailTokenRefresh` now
 * delegate here.
 */
import { logger } from '../../utils/logger';
import type { OAuthEndpointConfig, OAuthTokens } from './types';
import { normalizeTokenResponse } from './tokenExpiry';

/**
 * Upper bound on one token-endpoint round trip, body read included. Without
 * it a hung `/token` call never settles, and every later token request for
 * that integration joins the hung single-flight refresh.
 */
export const TOKEN_REQUEST_TIMEOUT_MS = 15_000;

/**
 * Build an authorization URL for the PKCE desktop-app flow. `extraParams`
 * carries provider quirks (Google: `access_type=offline` + `prompt=consent`;
 * Microsoft: `response_mode=query`).
 */
export function buildAuthUrl(
  config: OAuthEndpointConfig,
  state: string,
  codeChallenge: string,
  extraParams: Record<string, string> = {}
): string {
  const params = new URLSearchParams({
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    response_type: 'code',
    scope: config.scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    ...extraParams,
  });

  return `${config.auth_url}?${params.toString()}`;
}

/**
 * Exchange an authorization code for an access/refresh-token pair. Includes
 * `client_secret` when the config carries one (required by Google Desktop-app
 * and Microsoft confidential clients even though RFC 8252 §8.5 discourages it
 * for public native apps).
 *
 * Throws if `codeVerifier` is missing (PKCE is required by RFC 8252) or if the
 * token-exchange HTTP response is not OK.
 */
export async function exchangeCodeForTokens(
  code: string,
  config: OAuthEndpointConfig,
  codeVerifier?: string
): Promise<OAuthTokens> {
  const params = new URLSearchParams({
    code,
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    grant_type: 'authorization_code',
  });

  if (config.client_secret) {
    params.append('client_secret', config.client_secret);
  }

  if (codeVerifier) {
    params.append('code_verifier', codeVerifier);
  } else {
    throw new Error('PKCE code_verifier is required (RFC 8252)');
  }

  logger.debug('Token exchange request details', {
    token_url: config.token_url,
    has_code: !!code,
    has_code_verifier: !!codeVerifier,
    has_client_secret: !!config.client_secret,
  });

  const response = await fetch(config.token_url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
  });

  logger.debug('Token exchange response received', {
    status: response.status,
    ok: response.ok,
    statusText: response.statusText,
  });

  if (!response.ok) {
    const error = await response.text();
    logger.error('Token exchange failed', {
      status: response.status,
      error_response: error,
      client_id_prefix: config.client_id.substring(0, 20) + '...',
    });
    throw new Error('Token exchange failed');
  }

  const tokens = await response.json();
  return normalizeTokenResponse(tokens);
}

/**
 * Refresh an OAuth token pair using the stored refresh_token.
 *
 * Throws `OAUTH_REAUTH_REQUIRED` when the provider returns `invalid_grant`
 * (the refresh token has been revoked or expired and the user must redo the
 * OAuth flow). Any other non-OK response surfaces as a generic
 * `Token refresh failed: <body>` error so the caller can log it without losing
 * the upstream payload.
 */
export async function performTokenRefresh(
  refresh_token: string,
  config: OAuthEndpointConfig
): Promise<OAuthTokens> {
  const params = new URLSearchParams({
    refresh_token,
    client_id: config.client_id,
    grant_type: 'refresh_token',
  });

  if (config.client_secret) {
    params.append('client_secret', config.client_secret);
  }

  const response = await fetch(config.token_url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = await response.text();
    // Parse the provider's error response to detect revoked/expired grants.
    try {
      const errorJson = JSON.parse(errorText);
      if (errorJson.error === 'invalid_grant') {
        throw new Error('OAUTH_REAUTH_REQUIRED');
      }
    } catch (parseError) {
      if (
        parseError instanceof Error &&
        parseError.message === 'OAUTH_REAUTH_REQUIRED'
      ) {
        throw parseError;
      }
      // Not JSON — fall through to the generic error.
    }
    throw new Error(`Token refresh failed: ${errorText}`);
  }

  const tokens = await response.json();
  return normalizeTokenResponse(tokens, refresh_token);
}
