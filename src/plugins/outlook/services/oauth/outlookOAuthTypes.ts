// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook (Microsoft 365) OAuth types — Story 54.1.
 *
 * Pure type module. The token blob shape is the oauth-core `OAuthTokens`
 * (stored under the `personalflow-outlook-oauth` keychain service); these are
 * the Outlook-specific shapes around it.
 */

/**
 * Per-flow endpoint config for the Microsoft identity platform. Structurally
 * assignable to oauth-core's `OAuthEndpointConfig` — it simply never carries a
 * secret: Outlook is a public client (PKCE only).
 */
export interface OutlookOAuthConfig {
  client_id: string;
  /** Identity-platform tenant segment (`common`, `organizations`, a GUID…). */
  tenant: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

/**
 * In-flight OAuth attempt, keyed by the `state` parameter. Lives only in
 * main-process memory (see `OutlookOAuthStateStore`): the loopback server dies
 * with the process, so persisting it would change nothing observable.
 */
export interface OutlookOAuthState {
  integration_id: string;
  /** PKCE secret — never leaves the main process. */
  code_verifier: string;
  /** Loopback redirect the authorization request used (must match on exchange). */
  redirect_uri: string;
  /** Tenant the authorization request used (must match on exchange). */
  tenant: string;
  /**
   * The account was already `connected` when this attempt started. A failed
   * or refused reconnect then leaves that connection in place instead of
   * marking the entity `error`.
   */
  was_connected: boolean;
  /**
   * Ms on the store's clock after which the attempt is rejected (epoch by
   * default; the service runs the store on a monotonic clock).
   */
  expires_at: number;
}

/** The slice of Graph `GET /v1.0/me` the Integration entity records. */
export interface OutlookUserInfo {
  /** `mail ?? userPrincipalName`. */
  email: string;
  id: string;
  name?: string;
}

/** Payload of the `outlook:oauth:completed` renderer event. */
export interface OutlookOAuthCompletion {
  integration_id: string;
  email: string;
  oauth_state: string;
}
