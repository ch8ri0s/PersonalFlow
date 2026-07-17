// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — keychain helpers.
 *
 * Mirrors storeTokensInKeychain/getTokensFromKeychain/getValidAccessToken in
 * `../services/LinkedInApiHelpers.ts`, but scoped to `DMA_KEYCHAIN_SERVICE`
 * so DMA tokens never share a keychain entry with the extension's OAuth
 * tokens (stored under 'personalflow-linkedin-oauth').
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { SecureStorage } from '../../core/types';
import type { OAuthTokens } from '../services/LinkedInApiHelpers';
import { DMA_KEYCHAIN_SERVICE } from './dmaConstants';

/** Store DMA OAuth tokens securely via the plugin's SecureStorage interface. */
export async function storeDmaTokensInKeychain(
  integration_id: string,
  tokens: OAuthTokens,
  secureStorage: SecureStorage
): Promise<void> {
  await secureStorage.setPassword(
    DMA_KEYCHAIN_SERVICE,
    integration_id,
    JSON.stringify(tokens)
  );
  logger.info('DMA OAuth tokens stored securely in system keychain', {
    integration_id: integration_id.substring(0, 8) + '...',
  });
}

/** Retrieve DMA OAuth tokens via the plugin's SecureStorage interface. */
export async function getDmaTokensFromKeychain(
  integration_id: string,
  secureStorage: SecureStorage
): Promise<OAuthTokens | null> {
  const tokenData = await secureStorage.getPassword(
    DMA_KEYCHAIN_SERVICE,
    integration_id
  );
  if (!tokenData) return null;

  try {
    return JSON.parse(tokenData) as OAuthTokens;
  } catch (error) {
    logger.error('Failed to parse DMA tokens from keychain:', error as Error);
    return null;
  }
}

/** Delete DMA OAuth tokens for a given integration id. */
export async function deleteDmaTokensFromKeychain(
  integration_id: string,
  secureStorage: SecureStorage
): Promise<boolean> {
  return secureStorage.deletePassword(DMA_KEYCHAIN_SERVICE, integration_id);
}

/** Get a valid DMA access token, checking expiry. */
export async function getValidDmaAccessToken(
  integration_id: string,
  getEntity: (id: string) => Promise<ServiceResult<unknown>>,
  secureStorage: SecureStorage
): Promise<ServiceResult<string>> {
  try {
    const integration = await getEntity(integration_id);
    if (!integration.success || !integration.data)
      throw new Error('DMA integration not found');

    const tokens = await getDmaTokensFromKeychain(
      integration_id,
      secureStorage
    );
    if (!tokens) throw new Error('No DMA tokens found in keychain');

    if (tokens.expires_at && new Date() > new Date(tokens.expires_at)) {
      throw new Error(
        'LinkedIn DMA access token expired. Please reconnect your account.'
      );
    }

    return { success: true, data: tokens.access_token };
  } catch (error) {
    logger.error('Get valid DMA access token error:', {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to get DMA access token',
    };
  }
}
