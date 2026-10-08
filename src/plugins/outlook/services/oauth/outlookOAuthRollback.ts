// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Quiet rollback helpers for a failed Outlook OAuth callback.
 *
 * First-time connect: drop the half-written grant and mark `error`.
 * Reconnect: put the previous grant back so a failed `markConnected` cannot
 * empty the keychain of an account that is still `connected`.
 */
import { logger } from '../../../../utils/logger';
import type { OAuthTokenStore } from '../../../oauth-core/OAuthTokenStore';
import type { OAuthTokens } from '../../../oauth-core/types';
import { markError, type OutlookEntityService } from './outlookOAuthEntities';
import type { OutlookOAuthState } from './outlookOAuthTypes';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function rollbackStoredTokens(
  tokenStore: OAuthTokenStore,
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
    logger.error('Failed to roll back Outlook tokens after a failed callback', {
      error: describeError(error),
    });
  }
}

/** A reconnect of a `connected` account leaves that connection in place. */
export async function markAttemptFailedQuietly(
  entityService: OutlookEntityService,
  attempt: Pick<OutlookOAuthState, 'integration_id' | 'was_connected'>
): Promise<void> {
  if (attempt.was_connected) return;
  try {
    await markError(entityService, attempt.integration_id);
  } catch (error) {
    logger.error('Failed to mark Outlook integration as error', {
      error: describeError(error),
    });
  }
}
