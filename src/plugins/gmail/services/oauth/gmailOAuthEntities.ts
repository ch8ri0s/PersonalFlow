// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth entity + consent helpers.
 *
 * Extracted from {@link GmailOAuthService} (god-file split). These functions
 * own the Integration entity provisioning and its `disconnected` status
 * writes, the Consent record lifecycle, and the best-effort Google token
 * revocation. They take their dependencies per
 * call so they stay free of instance state; behavior is byte-identical with
 * the prior inline `createIntegrationEntity` / `createConsentEntity` /
 * `revokeConsent` / `revokeGoogleToken` private methods.
 */

import { logger } from '../../../../utils/logger.js';
import type {
  EntityService,
  Entity,
} from '../../../../services/kg/EntityService.types';
import type { SecureStorage } from '../../../core/types';
import type { OAuthConfig, OAuthTokens } from './gmailOAuthTypes';

/** Keychain service name for the per-integration Gmail client secret. */
const GMAIL_CLIENT_SECRET_KEYCHAIN_SERVICE = 'personalflow-gmail-client-secret';

export async function createIntegrationEntity(
  entityService: EntityService,
  secureStorage: SecureStorage,
  config: OAuthConfig
): Promise<Entity> {
  const result = await entityService.createEntity('Integration', {
    integration_type: 'gmail',
    client_id: config.client_id,
    // client_secret stored in keychain, NOT in entity properties
    redirect_uri: config.redirect_uri,
    scopes: config.scopes,
    status: 'pending',
    provider: 'gmail',
  });

  // Store client_secret securely in keychain (not in plaintext SQLite)
  if (config.client_secret && result.success && result.data) {
    await secureStorage.setPassword(
      GMAIL_CLIENT_SECRET_KEYCHAIN_SERVICE,
      result.data.id,
      config.client_secret
    );
  }

  if (!result.success || !result.data) {
    throw new Error('Failed to create integration entity');
  }

  return result.data;
}

/**
 * Reuse the Gmail Integration entity or create a fresh one, and flip it to
 * `pending` for the new attempt. `wasConnected` reports whether a working
 * connection existed before that flip, so a failed reconnect can put
 * `connected` back (DW-201). A `pending` status is transient — an earlier
 * reconnect that was abandoned or is still open left it — so it counts as
 * connected when the keychain still holds the earlier grant
 * (`hasStoredGrant`), the durable evidence of a connection.
 */
export async function resolveGmailIntegrationEntity(
  entityService: EntityService,
  secureStorage: SecureStorage,
  config: OAuthConfig,
  hasStoredGrant: (integrationId: string) => Promise<boolean> = async () =>
    false
): Promise<{ integration: Entity; wasConnected: boolean }> {
  const existing = await entityService.queryEntities({
    type: 'Integration',
    properties: { provider: 'gmail' },
  });
  if (
    existing.success &&
    existing.data?.entities &&
    existing.data.entities.length > 0
  ) {
    const integration = existing.data.entities[0];
    // Read before the `pending` write below can touch the entity.
    const status = integration.properties?.status;
    const wasConnected =
      status === 'connected' ||
      (status === 'pending' && (await hasStoredGrant(integration.id)));
    await entityService.updateEntity(integration.id, {
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      status: 'pending',
    });
    if (config.client_secret) {
      await secureStorage.setPassword(
        GMAIL_CLIENT_SECRET_KEYCHAIN_SERVICE,
        integration.id,
        config.client_secret
      );
    }
    logger.info('Reusing existing Integration entity', {
      integration_id: integration.id.substring(0, 8) + '...',
    });
    return { integration, wasConnected };
  }
  return {
    integration: await createIntegrationEntity(
      entityService,
      secureStorage,
      config
    ),
    wasConnected: false,
  };
}

/**
 * Settle the status of a loopback attempt that ended without a grant.
 * A reconnect of a `connected` account leaves that connection in place (the
 * previous grant is still in the keychain); a first-time connect is `error`.
 * Throws when the write fails, so the caller decides how loud to be.
 */
export async function markGmailAttemptFailed(
  entityService: EntityService,
  integration_id: string,
  wasConnected: boolean
): Promise<void> {
  const result = await entityService.updateEntity(integration_id, {
    status: wasConnected ? 'connected' : 'error',
  });
  if (!result.success) {
    throw new Error(
      result.error || 'Failed to settle the Gmail integration status'
    );
  }
}

/** Flip the Gmail Integration entity to `disconnected`. */
export async function markIntegrationDisconnected(
  entityService: EntityService,
  integration_id: string
): Promise<void> {
  await entityService.updateEntity(integration_id, {
    status: 'disconnected',
    disconnected_at: new Date(),
  });
}

/**
 * Reconcile a stale `status:'connected'` Integration entity when its
 * keychain token has vanished (OS keychain reset, external revoke, etc.).
 * Without this, `GmailService.isConnected` and the integrations UI keep
 * advertising "connected" while every token fetch / refresh fails. Flipping
 * the entity to 'disconnected' makes the UI prompt a reconnect. Best-effort:
 * a failed update is logged, never thrown.
 */
export async function reconcileMissingCredentials(
  entityService: EntityService,
  integration_id: string
): Promise<void> {
  try {
    await markIntegrationDisconnected(entityService, integration_id);
    logger.warn('Gmail credentials missing — integration marked disconnected', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  } catch (error) {
    logger.error(
      'Failed to reconcile missing Gmail credentials',
      error as Error
    );
  }
}

export async function createConsentEntity(
  entityService: EntityService,
  scopes: string[]
): Promise<void> {
  await entityService.createEntity('Consent', {
    consent_type: 'gmail_integration',
    granted: true,
    purpose: 'Access Gmail data for contact intelligence',
    granted_scopes: scopes,
    granted_at: new Date(),
    revocable: true,
  });
}

export async function revokeConsent(
  entityService: EntityService
): Promise<void> {
  const consents = await entityService.queryEntities({
    type: 'Consent',
    properties: { consent_type: 'gmail_integration', granted: true },
  });

  if (consents.success && consents.data && consents.data.entities.length > 0) {
    for (const consent of consents.data.entities) {
      await entityService.updateEntity(consent.id, {
        granted: false,
        revoked_at: new Date(),
      });
    }
  }
}

/**
 * Revoke a Google OAuth token (best-effort).
 * Called before deleting local tokens on disconnect.
 */
export async function revokeGoogleToken(
  tokens: OAuthTokens | null
): Promise<void> {
  try {
    if (!tokens?.access_token) return;

    const token = tokens.refresh_token || tokens.access_token;
    const response = await fetch(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }
    );

    if (response.ok) {
      logger.info('Google OAuth token revoked successfully');
    } else {
      logger.warn('Google token revocation returned non-OK status', {
        status: response.status,
      });
    }
  } catch (error) {
    logger.warn('Google token revocation failed (proceeding with disconnect)', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
