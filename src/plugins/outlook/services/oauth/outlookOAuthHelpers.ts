// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook (Microsoft 365) OAuth pure helpers — Story 54.1.
 *
 * Tenant resolution, the per-tenant provider profile, the authorization URL,
 * and the Graph `/me` lookup. PKCE, code exchange and refresh are NOT
 * re-implemented here — they come from the shared `oauth-core` kit.
 *
 * Hosts: only `login.microsoftonline.com` (identity platform) and
 * `graph.microsoft.com` (Graph). Both are already on the network allowlist.
 */
import { logger } from '../../../../utils/logger';
import { buildAuthUrl } from '../../../oauth-core/oauthHttp';
import type { OAuthProviderProfile } from '../../../oauth-core/types';
import type { OutlookOAuthConfig, OutlookUserInfo } from './outlookOAuthTypes';

/**
 * Read-only consent scopes for v1. `offline_access` yields a refresh token;
 * `openid profile User.Read` back the `/me` account lookup. Joined with a
 * single space this is exactly `Contacts.Read offline_access openid profile
 * User.Read`.
 */
export const OUTLOOK_OAUTH_SCOPES: readonly string[] = [
  'Contacts.Read',
  'offline_access',
  'openid',
  'profile',
  'User.Read',
];

/**
 * Keychain service holding the Outlook token blob, keyed by integration id.
 * Deliberately distinct from the dormant calendar connector's Microsoft
 * service so the two grants never overwrite each other.
 */
export const OUTLOOK_OAUTH_KEYCHAIN_SERVICE = 'personalflow-outlook-oauth';

/** Tenant used when `MICROSOFT_TENANT` is unset or invalid. */
export const DEFAULT_OUTLOOK_TENANT = 'common';

/**
 * Tenant segments are GUIDs, domain names or the `common`-style aliases. The
 * first and last characters must be alphanumeric, so `.`/`..` (which URL
 * normalisation would collapse into a different path) never pass.
 */
const TENANT_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;

const IDENTITY_HOST = 'https://login.microsoftonline.com';
const GRAPH_ME_URL =
  'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName';

/** Graph `/me` lookups abort after this long rather than hang the callback. */
const USER_INFO_TIMEOUT_MS = 15_000;

/**
 * Error surfaced when no Microsoft application (client) id is known: none
 * entered when approving the sync, and no build-time `MICROSOFT_CLIENT_ID`
 * fallback (Vite `define` injects '' when unset, so '' counts as missing).
 */
export const OUTLOOK_NOT_CONFIGURED_ERROR =
  'Outlook is not set up yet: enter your Microsoft application (client) ID ' +
  'when connecting Outlook.';

/** A Microsoft application (client) id is a GUID. */
const CLIENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const OUTLOOK_INVALID_CLIENT_ID_ERROR =
  'The Microsoft application (client) ID must be a GUID, for example ' +
  '00000000-0000-0000-0000-000000000000.';

export const OUTLOOK_INVALID_TENANT_ERROR =
  'The tenant must be a tenant ID, a domain name, or one of common, ' +
  'organizations, consumers.';

export const OUTLOOK_REGISTRATION_WHILE_CONNECTED_ERROR =
  'Disconnect Outlook before changing the Microsoft application ID.';

/** The trimmed, lower-cased client id, or null when it is not a GUID. */
export function normalizeOutlookClientId(
  raw: string | null | undefined
): string | null {
  const trimmed = raw?.trim() ?? '';
  return CLIENT_ID_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

/** True when `raw` is safe to interpolate as the tenant URL segment. */
export function isValidOutlookTenant(raw: string): boolean {
  return TENANT_PATTERN.test(raw);
}

/**
 * Normalize the configured tenant. The value is interpolated into the
 * authorization/token URL path, so anything outside the safe charset falls
 * back to `common` (with a warning) instead of reaching the URL.
 */
export function resolveOutlookTenant(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return DEFAULT_OUTLOOK_TENANT;
  if (!TENANT_PATTERN.test(trimmed)) {
    logger.warn('Invalid MICROSOFT_TENANT — falling back to "common"', {
      length: trimmed.length,
    });
    return DEFAULT_OUTLOOK_TENANT;
  }
  return trimmed;
}

/**
 * Outlook provider profile for one tenant. Public client: no secret is ever
 * sent (`usesClientSecret: false`); `response_mode=query` makes the identity
 * platform return the code on the loopback query string. `prompt=select_account`
 * always shows the account picker: with tenant `common` and a single Microsoft
 * browser session the platform would otherwise sign in silently as that
 * account, leaving no way to choose a work or a personal one.
 */
export function buildOutlookOAuthProfile(tenant: string): OAuthProviderProfile {
  return {
    id: 'outlook',
    authUrl: `${IDENTITY_HOST}/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `${IDENTITY_HOST}/${tenant}/oauth2/v2.0/token`,
    scopes: OUTLOOK_OAUTH_SCOPES,
    usesClientSecret: false,
    extraAuthParams: { response_mode: 'query', prompt: 'select_account' },
  };
}

/** Assemble the per-flow endpoint config from the tenant profile. */
export function buildOutlookOAuthConfig(options: {
  client_id: string;
  tenant: string;
  redirect_uri: string;
}): OutlookOAuthConfig {
  const profile = buildOutlookOAuthProfile(options.tenant);
  return {
    client_id: options.client_id,
    tenant: options.tenant,
    redirect_uri: options.redirect_uri,
    scopes: [...profile.scopes],
    auth_url: profile.authUrl,
    token_url: profile.tokenUrl,
  };
}

/**
 * Authorization URL for the PKCE (S256) loopback flow. oauth-core adds
 * `response_type=code` and `code_challenge_method=S256`; the profile adds
 * `response_mode=query`.
 */
export function buildOutlookAuthUrl(
  config: OutlookOAuthConfig,
  state: string,
  codeChallenge: string
): string {
  const profile = buildOutlookOAuthProfile(config.tenant);
  return buildAuthUrl(config, state, codeChallenge, profile.extraAuthParams);
}

interface GraphMeResponse {
  id?: string;
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
}

/**
 * Resolve the signed-in account via Graph `GET /v1.0/me`. Personal Microsoft
 * accounts often have no `mail`, so `userPrincipalName` is the fallback.
 * Throws on a non-2xx response or when no account identity comes back.
 */
export async function getOutlookUserInfo(
  accessToken: string
): Promise<OutlookUserInfo> {
  const response = await fetch(GRAPH_ME_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(USER_INFO_TIMEOUT_MS),
  });
  if (!response.ok) {
    logger.error('Graph /me lookup failed', { status: response.status });
    throw new Error(`Failed to fetch Outlook account (${response.status})`);
  }
  const me = (await response.json()) as GraphMeResponse;
  const email = me.mail || me.userPrincipalName;
  if (!me.id || !email) {
    throw new Error('Microsoft account returned no id or email');
  }
  return { email, id: me.id, name: me.displayName ?? undefined };
}
