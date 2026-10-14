// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Quiet rollback for a failed Gmail OAuth callback.
 *
 * First-time connect: drop the half-written grant.
 * Reconnect: put the previous grant back so a failed `/userinfo` or
 * `updateEntity` cannot empty the keychain of an account that still
 * had a working connection.
 */
import { logger } from '../../../../utils/logger';
import type { GmailOAuthTokenStore } from './GmailOAuthTokenStore';
import type { OAuthTokens } from './gmailOAuthTypes';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function rollbackStoredTokens(
  tokenStore: GmailOAuthTokenStore,
  integration_id: string,
  previousTokens: OAuthTokens | null
): Promise<void> {
  try {
    if (previousTokens) {
      await tokenStore.store(integration_id, previousTokens);
    } else {
      await tokenStore.delete(integration_id);
    }
  } catch (error) {
    logger.error('Failed to roll back Gmail tokens after a failed callback', {
      error: describeError(error),
    });
  }
}
