// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook Integration-entity helpers — Story 54.1.
 *
 * The `Integration{provider:'outlook'}` entity is METADATA ONLY: provider,
 * integration_type, status, account identity, timestamps, scopes and tenant.
 * Tokens live exclusively in the keychain (`personalflow-outlook-oauth`).
 *
 * Status lifecycle (first connect): `pending` (flow started) → `connected`
 * (callback fully succeeded) | `error` (denied, refused by consent, or the
 * exchange or `/me` failed); `disconnected` after Disconnect or when the
 * keychain blob is found missing.
 *
 * Reconnect of a `connected` account: the entity stays `connected` from the
 * start of the attempt through any denial or failure, and the previous grant
 * stays in the keychain (see `resolveIntegrationEntity` and
 * `outlookOAuthRollback`). Only a successful callback rewrites it.
 */
import type { PluginContext, PluginEntityChange } from '../../../core/types';
import type { OutlookUserInfo } from './outlookOAuthTypes';

export type OutlookEntityService = PluginContext['entityService'];
export type OutlookIntegrationEntity = NonNullable<
  PluginEntityChange['entity']
>;

export const OUTLOOK_PROVIDER = 'outlook';

/**
 * The (single, v1) Outlook Integration entity, or null when none exists.
 * Throws when the KG read fails: a failed lookup is not "no integration" —
 * treating it as one would report a false Disconnect or create a duplicate
 * entity that orphans the connected one's keychain grant.
 */
export async function getOutlookIntegration(
  entityService: OutlookEntityService
): Promise<OutlookIntegrationEntity | null> {
  const result = await entityService.queryEntities({
    type: 'Integration',
    properties: { provider: OUTLOOK_PROVIDER },
  });
  if (!result.success) {
    throw new Error(result.error || 'Outlook integration lookup failed');
  }
  if (!result.data?.entities?.length) return null;
  return result.data.entities[0];
}

/**
 * Reuse the existing Outlook Integration entity (reset to `pending`) or create
 * one. Throws when the KG write fails so the flow never opens a browser for an
 * attempt it cannot record.
 *
 * A `connected` entity is left exactly as it is: a reconnect must not cost the
 * user a working connection if the new sign-in is cancelled or fails, and a
 * quit mid-attempt must not strand the account in `pending`. `markConnected`
 * records the new grant's scopes and tenant once it succeeds.
 */
export async function resolveIntegrationEntity(
  entityService: OutlookEntityService,
  options: { scopes: readonly string[]; tenant: string }
): Promise<{ integration: OutlookIntegrationEntity; wasConnected: boolean }> {
  const pending = {
    integration_type: OUTLOOK_PROVIDER,
    status: 'pending',
    scopes: [...options.scopes],
    tenant: options.tenant,
  };
  const existing = await getOutlookIntegration(entityService);
  if (existing) {
    if (existing.properties?.status === 'connected') {
      return { integration: existing, wasConnected: true };
    }
    const updated = await entityService.updateEntity(existing.id, pending);
    if (!updated.success) {
      throw new Error(updated.error || 'Failed to update Outlook integration');
    }
    return { integration: existing, wasConnected: false };
  }
  const created = await entityService.createEntity('Integration', {
    provider: OUTLOOK_PROVIDER,
    ...pending,
  });
  if (!created.success || !created.data) {
    throw new Error(created.error || 'Failed to create Outlook integration');
  }
  return { integration: created.data, wasConnected: false };
}

/** Flip to `connected` with the account identity. Throws on a failed write. */
export async function markConnected(
  entityService: OutlookEntityService,
  integrationId: string,
  details: { user: OutlookUserInfo; scopes: readonly string[]; tenant: string }
): Promise<void> {
  const result = await entityService.updateEntity(integrationId, {
    status: 'connected',
    user_email: details.user.email,
    user_id: details.user.id,
    user_name: details.user.name ?? null,
    scopes: [...details.scopes],
    tenant: details.tenant,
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
