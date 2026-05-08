// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth Types
 *
 * Extracted from GmailService.ts to break the circular dependency between
 * the service class and its pure-function helpers (Phase A of the
 * GmailService split — see plan file). These types are also re-exported
 * from `GmailService.ts` for backward compatibility.
 */

export interface OAuthConfig {
  provider: 'gmail';
  client_id: string;
  /**
   * Google-specific: Desktop app OAuth clients include client_secret
   * While RFC 8252 Section 8.5 says native apps MUST NOT use client_secret,
   * Google's implementation expects it even for Desktop app clients
   * The client_secret is "optional" in Google's docs but practically required
   */
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  expires_at?: Date;
  scope?: string;
}
