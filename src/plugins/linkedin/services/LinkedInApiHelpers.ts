// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn API Helper Functions
 *
 * Extracted from LinkedInService to keep files under the max-lines limit.
 * Contains HTTP helpers, the OpenID Connect userinfo fetch, id_token claim
 * validation, and keychain token storage.
 *
 * OIDC MIGRATION (identity flow): the legacy `/v2/me` + `/v2/emailAddress`
 * pair required the deprecated `r_liteprofile` / `r_emailaddress` scopes and
 * is gone. Under "Sign In with LinkedIn using OpenID Connect" a single
 * authenticated call to `/v2/userinfo` returns sub/name/email/picture.
 */

import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  expires_at?: Date;
  scope?: string;
  /**
   * OIDC ID token (JWT) returned alongside the access token when the `openid`
   * scope is granted. Optional: LinkedIn omits it for non-OIDC grants, and it
   * is a defence-in-depth cross-check only — `/v2/userinfo` is the source of
   * truth for identity (see `validateLinkedInIdToken`).
   */
  id_token?: string;
}

import type { SecureStorage } from '../../core/types';

/** OIDC userinfo endpoint — replaces `/v2/me` + `/v2/emailAddress`. */
export const LINKEDIN_USERINFO_URL = 'https://api.linkedin.com/v2/userinfo';

/** `iss` claim LinkedIn stamps on its ID tokens. */
export const LINKEDIN_OIDC_ISSUER = 'https://www.linkedin.com/oauth';

/** Default tolerance for clock drift when checking time-based claims. */
export const ID_TOKEN_CLOCK_SKEW_SECONDS = 300;

/** Standard OIDC claims returned by LinkedIn's `/v2/userinfo`. */
export interface LinkedInUserInfo {
  /** Stable, provider-scoped subject identifier. Never reassigned. */
  sub: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  email?: string;
  email_verified?: boolean;
  picture?: string;
  locale?: string | { country?: string; language?: string };
}

/** Claims we read off the ID token. */
export interface LinkedInIdTokenClaims {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  iat?: number;
  nbf?: number;
  email?: string;
}

export type IdTokenValidation =
  | { valid: true; claims: LinkedInIdTokenClaims }
  | { valid: false; reason: string };

/** Build standard LinkedIn API headers */
export function buildLinkedInAuthHeaders(
  accessToken: string
): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    'X-Restli-Protocol-Version': '2.0.0',
  };
}

/**
 * Fetch the signed-in member's OIDC claims from `/v2/userinfo`.
 *
 * This is an *authenticated* call made with the freshly issued access token,
 * which is why it — not the ID token — is treated as the source of truth for
 * identity (see `validateLinkedInIdToken` for the rationale).
 */
export async function fetchLinkedInUserInfo(
  accessToken: string
): Promise<LinkedInUserInfo> {
  const response = await fetch(LINKEDIN_USERINFO_URL, {
    headers: buildLinkedInAuthHeaders(accessToken),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to get LinkedIn userinfo: ${response.status} ${response.statusText}`
    );
  }

  const json: unknown = await response.json();
  if (
    !json ||
    typeof json !== 'object' ||
    typeof (json as { sub?: unknown }).sub !== 'string' ||
    (json as { sub: string }).sub.length === 0
  ) {
    throw new Error('Unexpected LinkedIn userinfo payload: missing "sub"');
  }

  return json as LinkedInUserInfo;
}

/** Decode a base64url JWT segment into a plain object, or null if malformed. */
function decodeJwtSegment(segment: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function audienceMatches(
  aud: string | string[] | undefined,
  clientId: string
): boolean {
  if (typeof aud === 'string') return aud === clientId;
  if (Array.isArray(aud)) return aud.includes(clientId);
  return false;
}

/**
 * Validate the claims of a LinkedIn OIDC ID token.
 *
 * ⚠️ DELIBERATE SCOPE LIMIT — THIS DOES NOT VERIFY THE JWT SIGNATURE.
 *
 * Signature verification means fetching and caching LinkedIn's JWKS and doing
 * JWS/RS256 verification with `kid` rotation handling — a new runtime
 * dependency (e.g. `jose`) plus a network call on the auth path. We
 * deliberately do not take it, because we do not need the ID token to be
 * self-standing evidence:
 *
 *  1. The token arrives over the PKCE (S256) back-channel token exchange,
 *     straight from LinkedIn's TLS-authenticated token endpoint — never via
 *     the browser redirect. OpenID Connect Core §3.1.3.7 explicitly allows a
 *     client in that position to skip signature verification.
 *  2. Identity itself is read from `/v2/userinfo`, an authenticated call with
 *     the access token. Unverified JWT claims are never trusted as the source
 *     of truth; the caller cross-checks `id_token.sub` against `userinfo.sub`.
 *
 * So this is a decode-and-CHECK (never decode-and-trust): a token that is
 * malformed, from the wrong issuer, minted for a different `aud`, or expired
 * fails the connection outright.
 */
export function validateLinkedInIdToken(options: {
  id_token: string;
  client_id: string;
  /** Injectable for tests; defaults to now. */
  now?: Date;
  clock_skew_seconds?: number;
}): IdTokenValidation {
  const {
    id_token,
    client_id,
    now = new Date(),
    clock_skew_seconds = ID_TOKEN_CLOCK_SKEW_SECONDS,
  } = options;

  if (!client_id) {
    return { valid: false, reason: 'No client_id configured to validate aud' };
  }

  const segments = id_token.split('.');
  if (segments.length !== 3) {
    return { valid: false, reason: 'Malformed id_token: expected 3 segments' };
  }

  const payload = decodeJwtSegment(segments[1]);
  if (!payload) {
    return { valid: false, reason: 'Malformed id_token: undecodable payload' };
  }

  const claims = payload as LinkedInIdTokenClaims;

  if (claims.iss !== LINKEDIN_OIDC_ISSUER) {
    return {
      valid: false,
      reason: `Unexpected id_token issuer: ${String(claims.iss)}`,
    };
  }

  if (!audienceMatches(claims.aud, client_id)) {
    return {
      valid: false,
      reason: 'id_token aud does not match the configured client_id',
    };
  }

  if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
    return { valid: false, reason: 'id_token is missing a subject (sub)' };
  }

  if (typeof claims.exp !== 'number') {
    return { valid: false, reason: 'id_token is missing an expiry (exp)' };
  }

  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (claims.exp + clock_skew_seconds <= nowSeconds) {
    return { valid: false, reason: 'id_token has expired' };
  }

  if (
    typeof claims.nbf === 'number' &&
    claims.nbf - clock_skew_seconds > nowSeconds
  ) {
    return { valid: false, reason: 'id_token is not yet valid (nbf)' };
  }

  return { valid: true, claims };
}

/** Store OAuth tokens securely via the plugin's SecureStorage interface */
export async function storeTokensInKeychain(
  integration_id: string,
  tokens: OAuthTokens,
  secureStorage: SecureStorage
): Promise<void> {
  await secureStorage.setPassword(
    'personalflow-linkedin-oauth',
    integration_id,
    JSON.stringify(tokens)
  );
  logger.info('OAuth tokens stored securely in system keychain', {
    integration_id: integration_id.substring(0, 8) + '...',
  });
}

/** Retrieve OAuth tokens via the plugin's SecureStorage interface */
export async function getTokensFromKeychain(
  integration_id: string,
  secureStorage: SecureStorage
): Promise<OAuthTokens | null> {
  const tokenData = await secureStorage.getPassword(
    'personalflow-linkedin-oauth',
    integration_id
  );
  if (!tokenData) return null;

  try {
    return JSON.parse(tokenData) as OAuthTokens;
  } catch (error) {
    logger.error('Failed to parse tokens from keychain:', error as Error);
    return null;
  }
}

/** Get a valid access token, checking expiry */
export async function getValidAccessToken(
  integration_id: string,
  getEntity: (id: string) => Promise<ServiceResult<unknown>>,
  secureStorage: SecureStorage
): Promise<ServiceResult<string>> {
  try {
    const integration = await getEntity(integration_id);
    if (!integration.success || !integration.data)
      throw new Error('Integration not found');

    const tokens = await getTokensFromKeychain(integration_id, secureStorage);
    if (!tokens) throw new Error('No tokens found in keychain');

    if (tokens.expires_at && new Date() > new Date(tokens.expires_at)) {
      throw new Error(
        'LinkedIn access token expired. Please reconnect your account.'
      );
    }

    return { success: true, data: tokens.access_token };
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
