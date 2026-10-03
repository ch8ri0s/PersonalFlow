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
import { settingsClient } from '../../ipc/clients';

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
    logger.error('LinkedIn status not available:', {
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

/** Per-service connect channel (OAuth start, TCC prompt, or generic connect). */
export async function invokeConnectChannel(
  serviceId: string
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
    return globalThis.kg.invoke('macContacts:requestPermission', {});
  }
  if (serviceId === 'calendar') {
    logger.debug('Connecting Google Calendar');
    return globalThis.kg.invoke('calendar:connect', {});
  }
  return globalThis.kg.invoke(`${serviceId}:connect`, {});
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
  // The refresh schemas are `.strict()` empty objects — invoking with no
  // payload fails Zod validation, so always pass `{}`.
  return globalThis.kg.invoke(`${serviceId}:refresh`, {});
}
