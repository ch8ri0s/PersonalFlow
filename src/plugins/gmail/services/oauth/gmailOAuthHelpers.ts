// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth pure-function helpers.
 *
 * Originally extracted in Phase A of the GmailService split; Phase C
 * lifted `performGmailTokenRefresh` and Phase D added
 * `buildGmailOAuthConfig` once the stateful sub-service was in place.
 * These functions have NO instance state and NO `this` dependencies, so
 * each is independently testable from the OAuth lifecycle that calls them.
 */
import * as crypto from 'node:crypto';
import { logger } from '../../../../utils/logger.js';
import type { OAuthConfig, OAuthTokens } from './gmailOAuthTypes';

/**
 * Google Desktop-app OAuth scopes PersonalFLOW requests.
 *
 * Narrowed from `gmail.readonly` → `gmail.metadata` and
 * `calendar.readonly` → `calendar.events.readonly` to match actual
 * runtime access patterns (header-only Gmail reads via `format=metadata`
 * and primary-calendar event reads with no calendar list call). This
 * keeps the OAuth consent prompt honest and shortens Google verification.
 */
const GMAIL_OAUTH_SCOPES: readonly string[] = [
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
];

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/**
 * Refresh a token this long before its `expires_at`. Refreshing early keeps
 * a token that is seconds from death out of a live Gmail/Calendar request
 * (which would 401 mid-flight). Shared by `isAuthenticated` and
 * `getValidAccessToken` so their expiry verdicts cannot drift apart.
 */
export const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

/**
 * Google's standard access-token lifetime. Used to synthesize `expires_at`
 * when a token response omits `expires_in` (rare, but seen). Without it a
 * no-expiry token would be treated as "needs refresh" on every call and
 * trigger one network refresh per API request. Defaulting here means a
 * single refresh mints a token the expiry math can then trust.
 */
export const DEFAULT_TOKEN_EXPIRY_SECONDS = 3600;

/**
 * True when a stored token is at or inside the {@link TOKEN_EXPIRY_BUFFER_MS}
 * window before its `expires_at` (or already past it). A token with no
 * `expires_at` returns false here — the caller decides how to treat unknown
 * expiry based on refresh_token availability.
 */
export function isAccessTokenExpiring(expires_at?: Date | string): boolean {
  if (!expires_at) {
    return false;
  }
  return new Date(expires_at).getTime() <= Date.now() + TOKEN_EXPIRY_BUFFER_MS;
}

/**
 * Build the Gmail OAuth config from optional caller-provided credentials,
 * falling back to `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` from
 * `process.env`. Either source can fill in any individual field.
 *
 * Renamed from `getOAuthConfig` on the way out of `GmailOAuthService` —
 * `buildGmailOAuthConfig` reads unambiguously at module scope and matches
 * Phase A's renaming convention (`getUserInfo` → `getGmailUserInfo`).
 *
 * Notes:
 * - `redirect_uri` defaults to '' because the caller (startOAuthFlow) sets
 *   the actual `http://127.0.0.1:PORT` URI dynamically via the loopback
 *   server before calling `buildAuthUrl`.
 * - While RFC 8252 Section 8.5 says native apps MUST NOT use client_secret,
 *   Google's Desktop-app OAuth clients expect it sent in token exchange,
 *   which is why the helper plumbs it through rather than dropping it.
 */
export function buildGmailOAuthConfig(credentials?: {
  client_id?: string;
  client_secret?: string;
  redirect_uri?: string;
}): OAuthConfig {
  return {
    provider: 'gmail',
    client_id: credentials?.client_id || process.env.GOOGLE_CLIENT_ID || '',
    client_secret:
      credentials?.client_secret || process.env.GOOGLE_CLIENT_SECRET || '',
    redirect_uri: credentials?.redirect_uri || '',
    scopes: [...GMAIL_OAUTH_SCOPES],
    auth_url: GOOGLE_AUTH_URL,
    token_url: GOOGLE_TOKEN_URL,
  };
}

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

  // Default a missing expires_in to Google's standard TTL so expires_at is
  // always set; otherwise a no-expiry token forces a refresh on every call.
  const expires_in = tokens.expires_in ?? DEFAULT_TOKEN_EXPIRY_SECONDS;
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_type: tokens.token_type || 'Bearer',
    expires_in,
    expires_at: new Date(Date.now() + expires_in * 1000),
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

/**
 * Refresh a Google OAuth token pair using the stored refresh_token.
 *
 * Renamed from `performTokenRefresh` on the way out of GmailOAuthService —
 * unqualified `performTokenRefresh` reads ambiguously at module scope, the
 * same way Phase A renamed `getUserInfo` to `getGmailUserInfo`.
 *
 * Throws `OAUTH_REAUTH_REQUIRED` when Google returns `invalid_grant` (the
 * refresh token has been revoked or expired and the user must redo the OAuth
 * flow). Any other non-OK response surfaces as a generic
 * `Token refresh failed: <body>` error so the caller can log it without
 * losing the upstream payload.
 */
export async function performGmailTokenRefresh(
  refresh_token: string,
  config: OAuthConfig
): Promise<OAuthTokens> {
  // Google Desktop app OAuth token refresh
  const params = new URLSearchParams({
    refresh_token,
    client_id: config.client_id,
    grant_type: 'refresh_token',
  });

  // Add client_secret if provided (required by Google Desktop app OAuth)
  if (config.client_secret) {
    params.append('client_secret', config.client_secret);
  }

  const response = await fetch(config.token_url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const errorText = await response.text();
    // Parse Google's error response to detect revoked/expired grants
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
      // Not JSON, fall through to generic error
    }
    throw new Error(`Token refresh failed: ${errorText}`);
  }

  const tokens = await response.json();

  // Default a missing expires_in to Google's standard TTL so expires_at is
  // always set; otherwise a no-expiry token forces a refresh on every call.
  const expires_in = tokens.expires_in ?? DEFAULT_TOKEN_EXPIRY_SECONDS;
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || refresh_token,
    token_type: tokens.token_type || 'Bearer',
    expires_in,
    expires_at: new Date(Date.now() + expires_in * 1000),
    scope: tokens.scope,
  };
}
