// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — shared OAuth 2.0 primitives for provider plugins.
 *
 * Barrel for the reusable pieces: PKCE/CSRF generation, the HTTP helpers
 * (auth URL, code exchange, refresh), token-expiry math + normalization, the
 * keychain-bound token store, and the single-flight access-token provider.
 *
 * Provider plugins (Gmail, Calendar's Google/Microsoft connectors) build on
 * these instead of re-implementing the OAuth dance per provider.
 */
export type {
  OAuthTokens,
  OAuthEndpointConfig,
  OAuthProviderProfile,
  OAuthClientCredentials,
} from './types';
export {
  generateSecureToken,
  generateCodeVerifier,
  generateCodeChallenge,
} from './pkce';
export {
  TOKEN_EXPIRY_BUFFER_MS,
  DEFAULT_TOKEN_EXPIRY_SECONDS,
  isAccessTokenExpiring,
  normalizeTokenResponse,
  type RawTokenResponse,
} from './tokenExpiry';
export {
  buildAuthUrl,
  exchangeCodeForTokens,
  performTokenRefresh,
} from './oauthHttp';
export { OAuthTokenStore } from './OAuthTokenStore';
export {
  OAuthTokenProvider,
  type OAuthTokenProviderDeps,
} from './OAuthTokenProvider';
export {
  GOOGLE_OAUTH_KEYCHAIN_SERVICE,
  GOOGLE_OAUTH_PROFILE,
  MICROSOFT_OAUTH_KEYCHAIN_SERVICE,
  MICROSOFT_OAUTH_PROFILE,
} from './providers';
