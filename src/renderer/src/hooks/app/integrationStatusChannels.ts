// SPDX-License-Identifier: EUPL-1.2
/**
 * Stateless IPC helpers for `useIntegrationStatus`.
 *
 * Each function talks to one connector channel and returns plain data; the
 * hook owns React state, toasts and translations. Extracted so the hook body
 * stays under its component-size baseline (and keeps shrinking it).
 */
import { logger } from '../../utils/logger';
import type { IntegrationStatus } from '../../components/settings/types';
import {
  appleSyncClient,
  outlookClient,
  settingsClient,
} from '../../ipc/clients';
import { isAsyncOAuthIntegration } from '../../utils/integrationServiceMapping';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Best-effort load of the macContacts.lastImportAt / lastImportStats
 * settings. Failures are swallowed: these are supplemental display fields,
 * never required for the status object itself.
 */
export async function loadMacContactsImportStats(): Promise<{
  lastImportAt?: string;
  lastImportStats?: {
    created: number;
    updated: number;
    conflicts: number;
    errors: number;
  };
}> {
  try {
    const [importAtResult, statsResult] = await Promise.all([
      settingsClient.get({ key: 'macContacts.lastImportAt' }),
      settingsClient.get({ key: 'macContacts.lastImportStats' }),
    ]);

    const lastImportAt =
      importAtResult.success && importAtResult.data
        ? (importAtResult.data as string)
        : undefined;

    let lastImportStats;
    if (statsResult.success && statsResult.data) {
      const raw = statsResult.data;
      lastImportStats = typeof raw === 'string' ? JSON.parse(raw) : raw;
    }

    return { lastImportAt, lastImportStats };
  } catch (settingsErr) {
    logger.debug('Mac Contacts import settings not available:', {
      error: describeError(settingsErr),
    });
    return {};
  }
}

/** `linkedin:getStatus` → status, or null when the check fails. */
export async function fetchLinkedinStatus(): Promise<IntegrationStatus | null> {
  try {
    logger.debug('Loading LinkedIn status');
    const result = await globalThis.kg.invoke('linkedin:getStatus', {});
    if (!result.success) {
      logger.warn('LinkedIn status check failed:', result);
      return null;
    }
    const data = result.data;
    const status: IntegrationStatus = {
      connected: data.connected,
      authenticated: data.authenticated,
      email: data.email,
      lastSync: data.lastSync ? new Date(data.lastSync) : undefined,
    };
    logger.debug('LinkedIn status:', status);
    return status;
  } catch (error) {
    // AD-31 (Story 89.1): a hidden source registers no IPC channel, so this
    // is an expected miss, not an error (renderer hiding lands in 89.2).
    logger.debug('LinkedIn status not available:', {
      error: describeError(error),
    });
    return null;
  }
}

/** `macContacts:getStatus` plus import stats → status, or null on failure. */
export async function fetchMacContactsStatus(): Promise<IntegrationStatus | null> {
  try {
    const result = await globalThis.kg.invoke('macContacts:getStatus', {});
    if (!result.success) return null;
    const { lastImportAt, lastImportStats } =
      await loadMacContactsImportStats();
    return {
      connected: result.data.connected,
      lastSync: result.data.lastSync
        ? new Date(result.data.lastSync)
        : undefined,
      contactCount: result.data.contactCount,
      lastImportAt,
      lastImportStats,
    };
  } catch (error) {
    logger.debug('Mac Contacts status not available:', {
      error: describeError(error),
    });
    return null;
  }
}

/** `calendar:getStatus` → status, or null on failure. */
export async function fetchCalendarStatus(): Promise<IntegrationStatus | null> {
  try {
    const result = await globalThis.kg.invoke('calendar:getStatus', {});
    if (!result.success) return null;
    return {
      connected: result.data.connected,
      lastSync: result.data.lastSyncAt
        ? new Date(result.data.lastSyncAt)
        : undefined,
    };
  } catch (error) {
    logger.debug('Calendar status not available:', {
      error: describeError(error),
    });
    return null;
  }
}

/**
 * Story 54.2 — the last successful Outlook contact sync, or undefined when
 * there is none or it cannot be read (a display field, never required).
 */
async function fetchOutlookLastSync(): Promise<Date | undefined> {
  const result = await outlookClient.getSyncStatus();
  const lastCompletedAt = result.success
    ? result.data?.lastCompletedAt
    : undefined;
  return lastCompletedAt ? new Date(lastCompletedAt) : undefined;
}

/** `outlook:getStatus` (+ last sync when connected) → status, or null. */
export async function fetchOutlookStatus(): Promise<IntegrationStatus | null> {
  try {
    const result = await globalThis.kg.invoke('outlook:getStatus', {});
    if (!result.success || !result.data) return null;
    return {
      // Strict: only an explicit `true` counts as set up. Otherwise the
      // approval dialog asks for the Microsoft application ID on Connect.
      configured: result.data.configured === true,
      connected: result.data.connected,
      authenticated: result.data.authenticated,
      email: result.data.email,
      lastSync: result.data.connected
        ? await fetchOutlookLastSync()
        : undefined,
    };
  } catch (error) {
    logger.debug('Outlook status not available:', {
      error: describeError(error),
    });
    return null;
  }
}

/**
 * Services whose connect call only opens the system browser: authorization
 * lands later through the RFC 8252 loopback callback, so a success toast at
 * connect time would be premature — the `*:oauth:completed` event fires it.
 */
export function isAsyncOAuthService(serviceId: string): boolean {
  return isAsyncOAuthIntegration(serviceId);
}

/**
 * True when the Apple Contacts TCC request came back refused. The channel
 * resolves `{ success: true, data: { granted: false } }` on a denial, so the
 * caller has to read `granted`; an absent flag is not treated as a denial.
 */
export function isMacContactsDenial(serviceId: string, data: unknown): boolean {
  return (
    serviceId === 'macContacts' &&
    (data as { granted?: unknown } | null | undefined)?.granted === false
  );
}

/**
 * Per-service connect channel (OAuth start, TCC prompt, or generic connect).
 * A refused Apple Contacts TCC prompt is reported as a failure so the caller
 * shows an error rather than a success toast for a connect that did nothing.
 */
export async function invokeConnectChannel(
  serviceId: string,
  t: (key: string) => string
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  if (serviceId === 'gmail') {
    logger.debug('Starting Gmail OAuth flow');
    return globalThis.kg.invoke('gmail:startOAuth', {});
  }
  if (serviceId === 'linkedin') {
    logger.debug('Starting LinkedIn OAuth flow');
    return globalThis.kg.invoke('linkedin:startOAuth', {});
  }
  if (serviceId === 'macContacts') {
    logger.debug('Requesting Apple Contacts permission');
    const result = await globalThis.kg.invoke(
      'macContacts:requestPermission',
      {}
    );
    if (result?.success && isMacContactsDenial(serviceId, result.data)) {
      return {
        success: false,
        error: t(
          'settings.integrations.macContacts.permissionDeniedInstructions'
        ),
      };
    }
    return result;
  }
  if (serviceId === 'calendar') {
    logger.debug('Connecting Google Calendar');
    return globalThis.kg.invoke('calendar:connect', {});
  }
  if (serviceId === 'outlook') {
    logger.debug('Starting Outlook OAuth flow');
    return globalThis.kg.invoke('outlook:startOAuth', {});
  }
  return globalThis.kg.invoke(`${serviceId}:connect`, {});
}

/**
 * Per-service disconnect channel. Mac Contacts uses TCC permissions — macOS
 * doesn't let us revoke those programmatically, so we disconnect at the app
 * level: the service clears the connection flag, all apple_sync_state rows,
 * and import settings in one transaction; the user can fully revoke TCC via
 * System Settings → Privacy & Security. Everything else routes to
 * `<service>:disconnect`.
 */
export async function invokeDisconnectChannel(
  serviceId: string
): Promise<{ success: boolean; error?: string }> {
  if (serviceId === 'macContacts') {
    const result = await appleSyncClient.disconnect();
    return result.success
      ? { success: true }
      : { success: false, error: result.error };
  }
  return globalThis.kg.invoke(`${serviceId}:disconnect`, {});
}

/** Per-service refresh channel. */
export async function invokeRefreshChannel(
  serviceId: string
): Promise<{ success: boolean; error?: string }> {
  if (serviceId === 'gmail') {
    logger.debug('Forcing Gmail credential reload');
    return globalThis.kg.invoke('gmail:forceReloadCredentials', {});
  }
  if (serviceId === 'macContacts') {
    logger.debug('Refreshing Mac Contacts status');
    return globalThis.kg.invoke('macContacts:getStatus', {});
  }
  if (serviceId === 'linkedin') {
    // There is no `linkedin:refresh`: the plugin refreshes the OAuth tokens
    // of the connected Integration under `linkedin:refreshConnection`.
    logger.debug('Refreshing LinkedIn connection');
    return globalThis.kg.invoke('linkedin:refreshConnection', {});
  }
  if (serviceId === 'outlook') {
    // There is no `outlook:refresh`: refreshing re-reads the keychain-aware
    // status (which also reconciles a vanished token blob).
    logger.debug('Refreshing Outlook status');
    return globalThis.kg.invoke('outlook:getStatus', {});
  }
  // The refresh schemas are `.strict()` empty objects — invoking with no
  // payload fails Zod validation, so always pass `{}`.
  return globalThis.kg.invoke(`${serviceId}:refresh`, {});
}
