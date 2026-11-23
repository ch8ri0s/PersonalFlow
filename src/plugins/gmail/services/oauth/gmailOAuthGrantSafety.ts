// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * In-flight Gmail OAuth grant safety — Disconnect and failed reconnect
 * must not leave a live keychain blob or flip a cancelled attempt back
 * to `connected`.
 */
import { logger } from '../../../../utils/logger';
import type { EntityService } from '../../../../services/kg/EntityService.types';
import type { Entity } from '../../../../services/kg/EntityService.types';
import {
  createConsentEntity,
  markGmailAttemptFailed,
} from './gmailOAuthEntities';
import { rollbackStoredTokens } from './gmailOAuthRollback';
import type { GmailOAuthStateStore } from './GmailOAuthStateStore';
import type { GmailOAuthTokenStore } from './GmailOAuthTokenStore';
import type { OAuthTokens } from './gmailOAuthTypes';

export const GMAIL_OAUTH_STATE_INVALID = 'Invalid or expired OAuth state';

export interface GmailGrantSafety {
  entityService: EntityService;
  tokenStore: GmailOAuthTokenStore;
  oauthStateStore: GmailOAuthStateStore;
  unregisterCallback: (state: string) => void;
  /** DW-277 — cancel the attempt's no-callback timeout (no-op when none). */
  clearAbandonTimer: (state: string) => void;
  liveStateByIntegration: Map<string, string>;
  cancelledIntegrations: Set<string>;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function abandonLiveAttempt(
  safety: GmailGrantSafety,
  integration_id: string
): Promise<void> {
  safety.cancelledIntegrations.add(integration_id);
  const state = safety.liveStateByIntegration.get(integration_id);
  if (!state) return;
  safety.liveStateByIntegration.delete(integration_id);
  await dropAttempt(
    safety,
    state,
    'Failed to drop in-flight Gmail OAuth state'
  );
}

/**
 * DW-278 — make `state` the live attempt for the integration. Called only once
 * `startOAuthFlow` holds the loopback slot, so the attempt it replaces can no
 * longer receive a callback: its callback, timeout and state record go. The
 * cancel flag is lifted without ever being set, so a refresh running
 * meanwhile never reads this as a Disconnect. Never throws. Resolves the
 * dropped attempt's state (DW-310), or `null` when none was replaced.
 */
export async function replaceLiveAttempt(
  safety: GmailGrantSafety,
  integration_id: string,
  state: string
): Promise<string | null> {
  safety.cancelledIntegrations.delete(integration_id);
  const previous = safety.liveStateByIntegration.get(integration_id);
  safety.liveStateByIntegration.set(integration_id, state);
  if (!previous || previous === state) return null;
  await dropAttempt(
    safety,
    previous,
    'Failed to drop replaced Gmail OAuth state'
  );
  return previous;
}

/** Unregister, untime and delete one attempt. Logs a failed delete. */
async function dropAttempt(
  safety: GmailGrantSafety,
  state: string,
  failureMessage: string
): Promise<void> {
  safety.unregisterCallback(state);
  safety.clearAbandonTimer(state);
  try {
    await safety.oauthStateStore.delete(state);
  } catch (error) {
    logger.warn(failureMessage, { error: describeError(error) });
  }
}

/** One loopback attempt, captured when `startOAuthFlow` registers its callback. */
export interface GmailLoopbackAttempt {
  integrationId: string;
  state: string;
  /** The Integration was `connected` before start flipped it to `pending`. */
  wasConnected: boolean;
}

/**
 * DW-201 — release a loopback attempt that ended without a grant: the status
 * and cleanup half of Outlook's `onLoopbackCallback`. The callback is always
 * unregistered and the state record's delete always attempted. The status
 * settles only while this attempt is still the live one; otherwise Disconnect
 * or a newer attempt owns it. Never throws: the status write and state cleanup
 * are logged on failure. Resolves whether the attempt was still the live one.
 */
export async function releaseFailedAttempt(
  safety: GmailGrantSafety,
  attempt: GmailLoopbackAttempt
): Promise<boolean> {
  const { integrationId, state, wasConnected } = attempt;
  safety.unregisterCallback(state);
  safety.clearAbandonTimer(state);
  const stillLive =
    safety.liveStateByIntegration.get(integrationId) === state &&
    !safety.cancelledIntegrations.has(integrationId);
  if (stillLive) {
    safety.liveStateByIntegration.delete(integrationId);
    try {
      await markGmailAttemptFailed(
        safety.entityService,
        integrationId,
        wasConnected
      );
    } catch (error) {
      logger.error('Failed to settle Gmail integration after a failed OAuth', {
        error: describeError(error),
      });
    }
  }
  try {
    await safety.oauthStateStore.delete(state);
  } catch (error) {
    logger.warn('Failed to drop failed Gmail OAuth state', {
      error: describeError(error),
    });
  }
  return stillLive;
}

export function assertAttemptLive(
  safety: GmailGrantSafety,
  integration_id: string,
  state: string
): void {
  if (
    safety.cancelledIntegrations.has(integration_id) ||
    (safety.liveStateByIntegration.has(integration_id) &&
      safety.liveStateByIntegration.get(integration_id) !== state)
  ) {
    throw new Error(GMAIL_OAUTH_STATE_INVALID);
  }
}

export function assertNotDisconnected(entity: Entity): void {
  if (entity.properties?.status === 'disconnected') {
    throw new Error(GMAIL_OAUTH_STATE_INVALID);
  }
}

export function assertRefreshStillAllowed(
  safety: GmailGrantSafety,
  integration_id: string
): void {
  if (safety.cancelledIntegrations.has(integration_id)) {
    throw new Error(GMAIL_OAUTH_STATE_INVALID);
  }
}

export async function loadIntegration(
  entityService: EntityService,
  integration_id: string
): Promise<Entity> {
  const integration = await entityService.getEntity(integration_id);
  if (!integration.success || !integration.data) {
    throw new Error('Integration not found');
  }
  return integration.data;
}

export async function commitGmailGrant(
  safety: GmailGrantSafety,
  opts: {
    integrationId: string;
    state: string;
    tokens: OAuthTokens;
    userInfo: { email: string; id: string; name?: string };
    scopes: string[];
  }
): Promise<void> {
  const { integrationId, state, tokens, userInfo, scopes } = opts;
  const previousTokens = await safety.tokenStore.get(integrationId);
  let tokensStored = false;
  try {
    logger.debug('Storing tokens in keychain...');
    await safety.tokenStore.store(integrationId, tokens);
    tokensStored = true;
    logger.debug('Tokens stored successfully');

    assertAttemptLive(safety, integrationId, state);
    assertNotDisconnected(
      await loadIntegration(safety.entityService, integrationId)
    );

    logger.debug('Updating integration entity...');
    const marked = await safety.entityService.updateEntity(integrationId, {
      status: 'connected',
      user_email: userInfo.email,
      user_id: userInfo.id,
      user_name: userInfo.name,
      authorized_at: new Date(),
    });
    if (!marked.success) {
      throw new Error(marked.error || 'Failed to mark Gmail connected');
    }
    logger.debug('Integration entity updated');

    logger.debug('Creating consent entity...');
    await createConsentEntity(safety.entityService, scopes);
    logger.debug('Consent entity created');

    await safety.oauthStateStore.delete(state);
    safety.liveStateByIntegration.delete(integrationId);
    safety.clearAbandonTimer(state);
    logger.debug('OAuth state cleaned up');
  } catch (error) {
    if (tokensStored) {
      await undoStoredGrant(safety, integrationId, previousTokens);
    }
    throw error;
  }
}

async function undoStoredGrant(
  safety: GmailGrantSafety,
  integration_id: string,
  previousTokens: OAuthTokens | null
): Promise<void> {
  if (safety.cancelledIntegrations.has(integration_id)) {
    try {
      await safety.tokenStore.delete(integration_id);
    } catch (error) {
      logger.error('Failed to drop Gmail tokens after a cancelled callback', {
        error: describeError(error),
      });
    }
    return;
  }
  await rollbackStoredTokens(safety.tokenStore, integration_id, previousTokens);
}
