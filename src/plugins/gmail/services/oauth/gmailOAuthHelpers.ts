// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth helpers — Google-specific glue over `oauth-core`.
 *
 * The provider-agnostic OAuth primitives (PKCE/CSRF generation, auth-URL
 * building, code exchange, token refresh, expiry math) now live in
 * `src/plugins/oauth-core/` and are shared with the Calendar plugin. This
 * module keeps only what is Google-specific — the requested scopes, the Google
 * endpoints, the env-backed config builder, and the Google userinfo fetch —
 * and re-exports the shared primitives under their original names so every
 * existing importer (and test) keeps resolving unchanged.
 */
import { buildAuthUrl as buildAuthUrlCore } from '../../../oauth-core/oauthHttp';
import type { OAuthConfig } from './gmailOAuthTypes';

// Re-export the provider-agnostic primitives under their historical names.
export {
  generateSecureToken,
  generateCodeVerifier,
  generateCodeChallenge,
} from '../../../oauth-core/pkce';
export {
  TOKEN_EXPIRY_BUFFER_MS,
  DEFAULT_TOKEN_EXPIRY_SECONDS,
  isAccessTokenExpiring,
} from '../../../oauth-core/tokenExpiry';
export { exchangeCodeForTokens } from '../../../oauth-core/oauthHttp';
export { performTokenRefresh as performGmailTokenRefresh } from '../../../oauth-core/oauthHttp';

/**
 * Google Desktop-app OAuth scopes PersonalFLOW requests.
 *
 * Narrowed from `gmail.readonly` → `gmail.metadata` and from `calendar` →
 * the two narrow Calendar read scopes, to match actual runtime access
 * patterns. This keeps the OAuth consent prompt honest and shortens Google
 * verification. The single Google grant covers Gmail, Contacts and Calendar.
 *
 * Each scope is here because a live call site needs it:
 * - `gmail.metadata` — header-only message reads (`format=metadata`, no `q`).
 * - `contacts.readonly` — People API `people/me/connections`.
 * - `calendar.events.readonly` — event reads on a known calendar id
 *   (`calendars/{id}/events`, incl. the Gmail plugin's `primary` shortcut).
 * - `calendar.calendarlist.readonly` — enumerating the account's calendars
 *   (`users/me/calendarList`) in `GoogleCalendarConnector.listCalendars` /
 *   `testConnection`. `calendar.events.readonly` does NOT authorize this
 *   endpoint, and the connector turns the resulting 403 into an empty list,
 *   so omitting it makes calendar sync silently report "0 calendars".
 *
 * NOTE: this list is hand-duplicated in `SecureConfigService.getOAuthFromEnv`.
 * Change both together.
 */
const GMAIL_OAUTH_SCOPES: readonly string[] = [
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
];

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

/**
 * Google auth-URL params on top of the standard PKCE set: request a refresh
 * token (`access_type=offline`) and always show consent so a refresh token is
 * re-issued (`prompt=consent`).
 */
const GOOGLE_AUTH_EXTRA_PARAMS = {
  access_type: 'offline',
  prompt: 'consent',
} as const;

/**
 * Build the Gmail OAuth config from optional caller-provided credentials,
 * falling back to `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` from
 * `process.env`. Either source can fill in any individual field.
 *
 * Notes:
 * - `redirect_uri` defaults to '' because the caller (startOAuthFlow) sets the
 *   actual `http://127.0.0.1:PORT` URI dynamically via the loopback server
 *   before calling `buildAuthUrl`.
 * - Google's Desktop-app OAuth clients expect `client_secret` in token
 *   exchange (RFC 8252 §8.5 notwithstanding), which is why it is plumbed
 *   through rather than dropped.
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
 * Fail fast on a missing client_id — Vite `define` injects '' when
 * GOOGLE_CLIENT_ID is unset at build time, which would otherwise produce a
 * malformed auth URL and Google would reject with "Error 400: invalid_request".
 */
export function assertGmailClientIdConfigured(config: OAuthConfig): void {
  if (config.client_id) return;
  throw new Error(
    'Gmail OAuth is not configured: GOOGLE_CLIENT_ID is empty. ' +
      'Create .env.local at the repo root with GOOGLE_CLIENT_ID and ' +
      'GOOGLE_CLIENT_SECRET, then fully restart `npm run dev` ' +
      '(Vite injects these at build time).'
  );
}

/**
 * Build the Google authorization URL for the desktop-app OAuth flow.
 * Delegates to the shared builder with Google's offline/consent params.
 */
export function buildAuthUrl(
  config: OAuthConfig,
  state: string,
  codeChallenge: string
): string {
  return buildAuthUrlCore(config, state, codeChallenge, {
    ...GOOGLE_AUTH_EXTRA_PARAMS,
  });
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
