// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — token expiry math + token-response normalization.
 *
 * Shared by every provider so their "is this token still good?" verdicts
 * cannot drift apart (see the OAuth-expiry-buffer learning). Extracted from
 * the Gmail OAuth helpers; the Gmail helpers re-export these constants and
 * `isAccessTokenExpiring` under their original names.
 */
import type { OAuthTokens } from './types';

/**
 * Refresh a token this long before its `expires_at`. Refreshing early keeps a
 * token that is seconds from death out of a live API request (which would 401
 * mid-flight). Shared by every `isAuthenticated` / `getValidAccessToken` path
 * so their expiry verdicts cannot drift apart.
 */
export const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

/**
 * Standard access-token lifetime, used to synthesize `expires_at` when a token
 * response omits `expires_in` (rare, but seen). Without it a no-expiry token
 * would be treated as "needs refresh" on every call and trigger one network
 * refresh per API request.
 */
export const DEFAULT_TOKEN_EXPIRY_SECONDS = 3600;

/**
 * True when a stored token is at or inside the {@link TOKEN_EXPIRY_BUFFER_MS}
 * window before its `expires_at` (or already past it). A token with no
 * `expires_at` returns false — the caller decides how to treat unknown expiry
 * based on refresh_token availability.
 */
export function isAccessTokenExpiring(expires_at?: Date | string): boolean {
  if (!expires_at) {
    return false;
  }
  return new Date(expires_at).getTime() <= Date.now() + TOKEN_EXPIRY_BUFFER_MS;
}

/** Raw token-endpoint JSON, before normalization. */
export interface RawTokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
}

/**
 * Normalize a raw token-endpoint response into {@link OAuthTokens}, defaulting
 * a missing `expires_in` to {@link DEFAULT_TOKEN_EXPIRY_SECONDS} and computing
 * `expires_at`. When `fallbackRefreshToken` is provided (refresh flow), it is
 * used if the response omits a rotated refresh token.
 */
export function normalizeTokenResponse(
  raw: RawTokenResponse,
  fallbackRefreshToken?: string
): OAuthTokens {
  const expires_in = raw.expires_in ?? DEFAULT_TOKEN_EXPIRY_SECONDS;
  return {
    access_token: raw.access_token,
    refresh_token: raw.refresh_token || fallbackRefreshToken,
    token_type: raw.token_type || 'Bearer',
    expires_in,
    expires_at: new Date(Date.now() + expires_in * 1000),
    scope: raw.scope,
  };
}
