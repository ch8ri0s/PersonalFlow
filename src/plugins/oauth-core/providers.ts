// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — canonical OAuth provider profiles + keychain service names.
 *
 * Endpoints, scopes, and secret policy live here as plain data so plugins
 * don't each hardcode them. The Gmail plugin and the Calendar plugin's Google
 * connector both reference `GOOGLE_OAUTH_KEYCHAIN_SERVICE` — the single Google
 * grant (Gmail + Calendar read scopes) is stored under one keychain blob, so
 * the constant lives once here rather than being duplicated as a string
 * literal across plugins.
 */
import type { OAuthProviderProfile } from './types';

/**
 * Keychain service name for the shared Google grant. Historically named for
 * Gmail (`personalflow-gmail-oauth`) because Gmail was the first consumer; the
 * Calendar plugin's Google connector reuses the very same blob.
 */
export const GOOGLE_OAUTH_KEYCHAIN_SERVICE = 'personalflow-gmail-oauth';

/**
 * Google Desktop-app OAuth profile. `scopes` documents the calendar-relevant
 * grant; the actual consent request is issued by the Gmail plugin with the
 * full Gmail+Contacts+Calendar scope set (see `gmailOAuthHelpers`). Refresh
 * ignores `scope`, so the Calendar token provider only relies on `tokenUrl`
 * and `usesClientSecret` here.
 */
export const GOOGLE_OAUTH_PROFILE: OAuthProviderProfile = {
  id: 'google',
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  scopes: ['https://www.googleapis.com/auth/calendar.events.readonly'],
  usesClientSecret: true,
  extraAuthParams: {
    access_type: 'offline',
    prompt: 'consent',
  },
};

/**
 * Keychain service name for the Microsoft Graph grant. Distinct from Google —
 * Microsoft is its own account with its own tokens.
 */
export const MICROSOFT_OAUTH_KEYCHAIN_SERVICE = 'personalflow-microsoft-oauth';

/**
 * Microsoft identity platform (v2.0) OAuth profile for the `common` tenant.
 * Graph calendar reads use the `Calendars.Read` scope; `offline_access` is
 * required to obtain a refresh token. Public desktop clients on the Microsoft
 * platform use PKCE without a client secret.
 */
export const MICROSOFT_OAUTH_PROFILE: OAuthProviderProfile = {
  id: 'microsoft',
  authUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scopes: [
    'https://graph.microsoft.com/Calendars.Read',
    'https://graph.microsoft.com/User.Read',
    'offline_access',
  ],
  usesClientSecret: false,
  extraAuthParams: {
    response_mode: 'query',
  },
};
