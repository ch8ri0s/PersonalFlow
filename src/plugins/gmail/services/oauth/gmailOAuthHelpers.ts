// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth pure-function helpers.
 *
 * Phase A of the GmailService split — see plan file. These functions have
 * NO instance state and NO `this` dependencies; extracting them shrinks
 * GmailService.ts and makes them independently testable. Phase B will
 * extract the stateful OAuth methods into a `GmailOAuthService` class.
 */
import * as crypto from 'node:crypto';
import { logger } from '../../../../utils/logger.js';
import type { OAuthConfig, OAuthTokens } from './gmailOAuthTypes';

/**
 * Generate a cryptographically secure random state token (base64url-encoded
 * 32 bytes). Used as the OAuth `state` parameter to defend against CSRF
 * during the auth-code callback (RFC 8252 Section 5.3.5).
 */
export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Generate a PKCE code verifier (base64url-encoded 64 bytes, well above the
 * 43-octet minimum from RFC 7636 Section 4.1). Stored secret-side; the
 * derived challenge travels in the auth URL.
 */
export function generateCodeVerifier(): string {
  return crypto.randomBytes(64).toString('base64url');
}

/**
 * Derive the PKCE S256 code challenge for a given verifier
 * (RFC 7636 Section 4.2). Returns the base64url-encoded SHA-256 digest.
 */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  hash.update(verifier);
  return hash.digest('base64url');
}

/**
 * Build the Google authorization URL for the desktop-app OAuth flow.
 * Returns a string like `${config.auth_url}?client_id=...&...&prompt=consent`.
 */
export function buildAuthUrl(
  config: OAuthConfig,
  state: string,
  codeChallenge: string
): string {
  const params = new URLSearchParams({
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    response_type: 'code',
    scope: config.scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  });

  return `${config.auth_url}?${params.toString()}`;
}

/**
 * Exchange an authorization code for an access/refresh-token pair
 * (Google Desktop app OAuth — includes client_secret per Google's
 * implementation even though RFC 8252 says native apps shouldn't).
 *
 * Throws if `codeVerifier` is missing (PKCE is required by RFC 8252) or
 * if the token-exchange HTTP response is not OK.
 */
export async function exchangeCodeForTokens(
  code: string,
  config: OAuthConfig,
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

  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_type: tokens.token_type || 'Bearer',
    expires_in: tokens.expires_in,
    expires_at: tokens.expires_in
      ? new Date(Date.now() + tokens.expires_in * 1000)
      : undefined,
    scope: tokens.scope,
  };
}

/**
 * Fetch the Google user-info profile for the given access token.
 * Returns the email, Google-side `id`, and (when present) display name.
 */
export async function getGmailUserInfo(accessToken: string): Promise<{
  email: string;
  id: string;
  name?: string;
}> {
  const response = await fetch(
    'https://www.googleapis.com/oauth2/v2/userinfo',
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error('Failed to get user info');
  }

  const data = await response.json();
  return {
    email: data.email,
    id: data.id,
    name: data.name,
  };
}
