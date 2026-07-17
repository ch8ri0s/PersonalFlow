// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — OAuth PKCE + state-storage helpers (Story 59.1).
 *
 * Extracted from `LinkedInDmaService.ts` (Story 59.4 added scheduler/
 * lifecycle surface area to that class, pushing it over the `max-lines`
 * ESLint budget). Pure/narrow helpers — no class state; parameterized over
 * the narrow `SettingsService`-shaped dependency callers already have on
 * `PluginContext`. Behavior is unchanged from the pre-59.4 private methods
 * this replaces — a structural move only.
 */
import * as crypto from 'node:crypto';
import type { OAuthTokens } from '../services/LinkedInApiHelpers';
import type { SettingsService } from '../../../services/kg/SettingsService';

export interface DmaOAuthConfig {
  provider: 'linkedin_dma';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

export interface DmaOAuthState {
  integration_id: string;
  code_verifier?: string;
  initiated_at: Date;
  expires_at: Date;
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateCodeVerifier(): string {
  return crypto.randomBytes(64).toString('base64url');
}

export async function generateCodeChallenge(verifier: string): Promise<string> {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

export function buildDmaAuthUrl(
  config: DmaOAuthConfig,
  state: string,
  codeChallenge: string
): string {
  return `${config.auth_url}?${new URLSearchParams({
    response_type: 'code',
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
    state,
    scope: config.scopes.join(' '),
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString()}`;
}

export async function exchangeDmaCodeForTokens(
  code: string,
  config: DmaOAuthConfig,
  codeVerifier?: string
): Promise<OAuthTokens> {
  const params = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: config.client_id,
    redirect_uri: config.redirect_uri,
  });

  if (codeVerifier) {
    params.append('code_verifier', codeVerifier);
  } else {
    throw new Error('PKCE code_verifier is required (RFC 8252)');
  }

  const response = await fetch(config.token_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`DMA token exchange failed: ${error}`);
  }

  const tokens = await response.json();

  return {
    access_token: tokens.access_token,
    token_type: 'Bearer',
    expires_in: tokens.expires_in || 5184000,
    expires_at: new Date(Date.now() + (tokens.expires_in || 5184000) * 1000),
    scope: tokens.scope,
  };
}

export async function storeDmaOAuthState(
  settingsService: SettingsService,
  state: string,
  data: DmaOAuthState
): Promise<void> {
  await settingsService.setSetting({
    key: `dma_oauth_state_${state}`,
    value: data,
  });
}

export async function retrieveDmaOAuthState(
  settingsService: SettingsService,
  state: string
): Promise<DmaOAuthState | null> {
  const result = await settingsService.getSetting(`dma_oauth_state_${state}`);
  if (!result.success || !result.data) return null;
  const stateData = result.data as DmaOAuthState;
  if (new Date() > new Date(stateData.expires_at)) return null;
  return stateData;
}

export async function deleteDmaOAuthState(
  settingsService: SettingsService,
  state: string
): Promise<void> {
  await settingsService.deleteSetting(`dma_oauth_state_${state}`);
}
