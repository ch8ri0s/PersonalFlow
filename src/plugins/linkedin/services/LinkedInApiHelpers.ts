// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn API Helper Functions
 *
 * Extracted from LinkedInService to keep files under the max-lines limit.
 * Contains HTTP helpers, profile/email fetching, and name extraction.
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
}

import type { SecureStorage } from '../../core/types';

type LinkedInLocalized = { en_US?: string };
type LinkedInProfile = {
  id: string;
  firstName?: { localized?: LinkedInLocalized };
  lastName?: { localized?: LinkedInLocalized };
};

/** Build standard LinkedIn API headers */
export function buildLinkedInAuthHeaders(
  accessToken: string
): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    'X-Restli-Protocol-Version': '2.0.0',
  };
}

/** Fetch LinkedIn profile via API */
export async function fetchLinkedInProfile(
  accessToken: string
): Promise<LinkedInProfile> {
  const response = await fetch('https://api.linkedin.com/v2/me', {
    headers: buildLinkedInAuthHeaders(accessToken),
  });
  if (!response.ok) throw new Error('Failed to get LinkedIn profile');

  const json: unknown = await response.json();
  if (
    !json ||
    typeof json !== 'object' ||
    !('id' in json) ||
    typeof (json as { id?: unknown }).id !== 'string'
  ) {
    throw new Error('Unexpected LinkedIn profile payload');
  }

  return json as LinkedInProfile;
}

/** Fetch primary email address via LinkedIn API */
export async function fetchLinkedInEmail(accessToken: string): Promise<string> {
  const response = await fetch(
    'https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))',
    { headers: buildLinkedInAuthHeaders(accessToken) }
  );
  if (!response.ok) throw new Error('Failed to get LinkedIn email');
  const emailData = await response.json();
  return emailData.elements?.[0]?.['handle~']?.emailAddress || '';
}

/** Extract display name from LinkedIn profile response */
export function extractNameFromProfile(
  profile: LinkedInProfile
): string | undefined {
  const name =
    `${profile.firstName?.localized?.en_US || ''} ${profile.lastName?.localized?.en_US || ''}`.trim();
  return name || undefined;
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
