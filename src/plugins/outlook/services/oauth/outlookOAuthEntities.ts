// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook Integration-entity helpers — Story 54.1.
 *
 * The `Integration{provider:'outlook'}` entity is METADATA ONLY: provider,
 * integration_type, status, account identity, timestamps, scopes and tenant.
 * Tokens live exclusively in the keychain (`personalflow-outlook-oauth`).
 *
 * Status lifecycle: `pending` (flow started) → `connected` (callback fully
 * succeeded) | `error` (denied / exchange or `/me` failed); `disconnected`
 * after Disconnect or when the keychain blob is found missing.
 */
import type { PluginContext, PluginEntityChange } from '../../../core/types';
import type { OutlookUserInfo } from './outlookOAuthTypes';

export type OutlookEntityService = PluginContext['entityService'];
export type OutlookIntegrationEntity = NonNullable<
  PluginEntityChange['entity']
>;

export const OUTLOOK_PROVIDER = 'outlook';

/** The (single, v1) Outlook Integration entity, or null when none exists. */
export async function getOutlookIntegration(
  entityService: OutlookEntityService
): Promise<OutlookIntegrationEntity | null> {
  const result = await entityService.queryEntities({
    type: 'Integration',
    properties: { provider: OUTLOOK_PROVIDER },
  });
  if (!result.success || !result.data?.entities?.length) return null;
  return result.data.entities[0];
}

/**
 * Reuse the existing Outlook Integration entity (reset to `pending`) or create
 * one. Throws when the KG write fails so the flow never opens a browser for an
 * attempt it cannot record.
 */
export async function resolveIntegrationEntity(
  entityService: OutlookEntityService,
  options: { scopes: readonly string[]; tenant: string }
): Promise<OutlookIntegrationEntity> {
  const pending = {
    integration_type: OUTLOOK_PROVIDER,
    status: 'pending',
    scopes: [...options.scopes],
    tenant: options.tenant,
  };
  const existing = await getOutlookIntegration(entityService);
  if (existing) {
    const updated = await entityService.updateEntity(existing.id, pending);
    if (!updated.success) {
      throw new Error(updated.error || 'Failed to update Outlook integration');
    }
    return existing;
  }
  const created = await entityService.createEntity('Integration', {
    provider: OUTLOOK_PROVIDER,
    ...pending,
  });
  if (!created.success || !created.data) {
    throw new Error(created.error || 'Failed to create Outlook integration');
  }
  return created.data;
}

/** Flip to `connected` with the account identity. Throws on a failed write. */
export async function markConnected(
  entityService: OutlookEntityService,
  integrationId: string,
  details: { user: OutlookUserInfo; scopes: readonly string[] }
): Promise<void> {
  const result = await entityService.updateEntity(integrationId, {
    status: 'connected',
    user_email: details.user.email,
    user_id: details.user.id,
    user_name: details.user.name ?? null,
    scopes: [...details.scopes],
    authorized_at: new Date().toISOString(),
    disconnected_at: null,
  });
  if (!result.success) {
    throw new Error(result.error || 'Failed to mark Outlook connected');
  }
}

/** Flip to `error` after a failed/denied attempt. Throws on a failed write. */
export async function markError(
  entityService: OutlookEntityService,
  integrationId: string
): Promise<void> {
  const result = await entityService.updateEntity(integrationId, {
    status: 'error',
  });
  if (!result.success) {
    throw new Error(result.error || 'Failed to mark Outlook error');
  }
}

/** Flip to `disconnected` + `disconnected_at`. Throws on a failed write. */
export async function markDisconnected(
  entityService: OutlookEntityService,
  integrationId: string
): Promise<void> {
  const result = await entityService.updateEntity(integrationId, {
    status: 'disconnected',
    disconnected_at: new Date().toISOString(),
  });
  if (!result.success) {
    throw new Error(result.error || 'Failed to mark Outlook disconnected');
  }
}
