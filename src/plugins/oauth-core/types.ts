// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — shared OAuth 2.0 primitives for provider plugins.
 *
 * These types are the provider-agnostic seam that both the Gmail plugin and
 * the Calendar plugin (Google today; Microsoft/CalDAV next) build on. The
 * Gmail-specific `OAuthConfig` (with its `provider: 'gmail'` literal) and
 * `OAuthState` still live in `gmail/services/oauth/gmailOAuthTypes.ts`; the
 * canonical `OAuthTokens` shape lives HERE and is re-exported from there so
 * every existing importer keeps resolving.
 *
 * Pure type module — no runtime imports.
 */

/**
 * OAuth token pair as normalized by {@link normalizeTokenResponse}.
 *
 * `expires_at` is a `Date` at the type level, but note it round-trips through
 * JSON in the keychain (see OAuthTokenStore), so at runtime a value read back
 * from storage is an ISO string. Every consumer wraps it in `new Date(...)`
 * before doing time math, so both shapes are tolerated.
 */
export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  expires_at?: Date;
  scope?: string;
}

/**
 * The minimal per-request OAuth endpoint config the HTTP helpers consume.
 *
 * Provider-specific config types (e.g. Gmail's `OAuthConfig`) are structurally
 * assignable to this — they add fields (like a `provider` discriminant) but
 * never remove any of these.
 */
export interface OAuthEndpointConfig {
  client_id: string;
  /**
   * Included in token requests when present. Required by Google Desktop-app
   * clients and Microsoft confidential clients even though RFC 8252 §8.5 says
   * public native apps should omit it.
   */
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

/**
 * Static description of an OAuth provider — the parts that don't vary per
 * user or per flow. Used to build an {@link OAuthEndpointConfig} and to drive
 * the token-refresh path in {@link OAuthTokenProvider}.
 */
export interface OAuthProviderProfile {
  /** Stable provider id, e.g. `'google'`, `'microsoft'`. */
  id: string;
  /** Authorization endpoint (where the consent redirect goes). */
  authUrl: string;
  /** Token endpoint (code exchange + refresh). */
  tokenUrl: string;
  /** Scopes requested at consent. */
  scopes: readonly string[];
  /**
   * Whether to send `client_secret` in token requests. True for Google
   * Desktop-app clients and Microsoft confidential clients.
   */
  usesClientSecret: boolean;
  /**
   * Extra params appended to the authorization URL (e.g. Google's
   * `access_type=offline` + `prompt=consent`, Microsoft's `response_mode`).
   */
  extraAuthParams?: Record<string, string>;
}

/** Client credentials resolved per provider (from env or secure config). */
export interface OAuthClientCredentials {
  client_id?: string;
  client_secret?: string;
}
