// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Status / Permission / Connection-flag Operations
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 * Handles macOS TCC permission state, app-level connection flags, status
 * snapshot building, and the disconnect / requestPermission flows.
 *
 * Behaviour is preserved verbatim from the original facade methods; the
 * service-instance state (settings persistence, status cache, sync-state
 * lookup) is threaded through an explicit deps object.
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { SettingsService } from '../../../../services/kg/SettingsService';
import type { SyncState } from '../../../../types/sync';
import { MacContactsBridge } from '../../native/MacContactsBridge';
import { logger } from '../../../../utils/logger';

/** Shape of the cached status snapshot returned by getStatus(). */
export interface AppleContactsStatus {
  connected: boolean;
  available: boolean;
  permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
  canRequest?: boolean;
  lastSync?: string;
  contactCount?: number;
  sampleNames?: string[];
  reason?: string;
}

/** Dependencies required by status / permission operations */
export interface StatusOperationsDeps {
  settingsService?: SettingsService;
  isMacOS: () => boolean;
  getSyncStates: () => Promise<ServiceResult<SyncState[]>>;
}

/** Persist that the user has connected Apple Contacts */
export async function saveConnectionFlag(
  deps: StatusOperationsDeps
): Promise<void> {
  if (!deps.settingsService) return;
  try {
    await deps.settingsService.setSetting({
      key: 'macContacts.connected',
      value: true,
      category: 'integrations',
    });
  } catch (error) {
    logger.warn('saveConnectionFlag failed (non-fatal)', {
      error: (error as Error).message,
    });
  }
}

/** Clear the user-level connection flag (app-level disconnect). */
export async function clearConnectionFlag(
  deps: StatusOperationsDeps
): Promise<void> {
  if (!deps.settingsService) return;
  try {
    await deps.settingsService.setSetting({
      key: 'macContacts.connected',
      value: false,
      category: 'integrations',
    });
  } catch (error) {
    logger.warn('clearConnectionFlag failed (non-fatal)', {
      error: (error as Error).message,
    });
  }
}

/** Check if the user previously connected Apple Contacts */
export async function getConnectionFlag(
  deps: StatusOperationsDeps
): Promise<boolean> {
  if (!deps.settingsService) return false;
  try {
    const result = await deps.settingsService.getSetting(
      'macContacts.connected'
    );
    return result.success && result.data === true;
  } catch {
    return false;
  }
}

async function fetchContactPreview(
  bridge: MacContactsBridge
): Promise<{ contactCount?: number; sampleNames?: string[] }> {
  try {
    const macContacts = await bridge.list();
    return {
      contactCount: macContacts.length,
      sampleNames: macContacts
        .slice(0, 3)
        .map((c) => [c.first_name, c.last_name].filter(Boolean).join(' '))
        .filter((name) => name.length > 0),
    };
  } catch {
    return {};
  }
}

async function fetchLastSync(
  deps: StatusOperationsDeps
): Promise<string | undefined> {
  const syncStatesResult = await deps.getSyncStates();
  if (!syncStatesResult.success || !syncStatesResult.data?.length) {
    return undefined;
  }
  const [firstState, ...restStates] = syncStatesResult.data;
  const mostRecent = restStates.reduce((latest, current) => {
    const cur = current.last_synced
      ? new Date(current.last_synced)
      : new Date(0);
    const lat = latest.last_synced ? new Date(latest.last_synced) : new Date(0);
    return cur > lat ? current : latest;
  }, firstState);
  return mostRecent.last_synced
    ? new Date(mostRecent.last_synced).toISOString()
    : undefined;
}

/**
 * Build the Apple Contacts integration status snapshot.
 * Returns the snapshot data (without caching); the caller owns the cache.
 */
export async function buildStatus(
  deps: StatusOperationsDeps
): Promise<ServiceResult<AppleContactsStatus>> {
  if (!deps.isMacOS()) {
    return {
      success: true,
      data: {
        connected: false,
        available: false,
        reason: 'Not running on macOS',
      },
    };
  }

  try {
    const bridge = MacContactsBridge.getInstance();
    const status = await bridge.getStatus();
    const isAuthorized = status.authorized;
    // App-level connection: requires BOTH macOS TCC authorization AND an
    // explicit user connect. Disconnect() clears the flag so a user who
    // disconnects stays disconnected even though TCC remains granted at OS level.
    const hasConnectionFlag = await getConnectionFlag(deps);
    const isConnected = isAuthorized && hasConnectionFlag;

    const { contactCount, sampleNames } = isConnected
      ? await fetchContactPreview(bridge)
      : {};
    const lastSync = isConnected ? await fetchLastSync(deps) : undefined;

    return {
      success: true,
      data: {
        connected: isConnected,
        available: status.supported,
        permission:
          status.permission ?? (isAuthorized ? 'authorized' : 'notDetermined'),
        canRequest:
          status.permission !== 'denied' &&
          status.permission !== 'restricted' &&
          !isConnected,
        lastSync,
        contactCount,
        sampleNames,
      },
    };
  } catch (error) {
    logger.error('Failed to get Apple Contacts status:', {
      error: error as Error,
    });
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Get permission status from macOS.
 * Required by IPC handlers for permission management.
 */
export async function getPermissionStatus(deps: StatusOperationsDeps): Promise<
  ServiceResult<{
    status: 'authorized' | 'denied' | 'notDetermined' | 'restricted';
    canRequest: boolean;
  }>
> {
  if (!deps.isMacOS()) {
    return {
      success: false,
      error: 'Not running on macOS',
    };
  }

  try {
    // Use Swift MacContactsBridge to get actual permission status
    const bridge = MacContactsBridge.getInstance();
    const status = await bridge.getStatus();

    logger.debug('Apple Contacts permission status:', status);

    return {
      success: true,
      data: {
        status:
          status.permission ??
          (status.authorized ? 'authorized' : 'notDetermined'),
        canRequest:
          status.permission !== 'denied' &&
          status.permission !== 'restricted' &&
          !status.authorized,
      },
    };
  } catch (error) {
    logger.error('Failed to get permission status:', {
      error: error as Error,
    });
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

/**
 * Request permission to access macOS Contacts.
 * Required by IPC handlers for permission flow.
 *
 * Persists the connection flag on success and invalidates the status cache via
 * the supplied callbacks; the caller owns those side effects.
 */
export async function requestPermission(
  deps: StatusOperationsDeps,
  hooks: {
    invalidateStatusCache: () => void;
  }
): Promise<ServiceResult<{ granted: boolean }>> {
  logger.info('[Service] requestPermission called');

  if (!deps.isMacOS()) {
    logger.error('[Service] Not running on macOS', {
      platform: process.platform,
    });
    return {
      success: false,
      error: 'Not running on macOS',
    };
  }

  try {
    logger.info('[Service] Requesting permission via Swift bridge...');

    // Use Swift MacContactsBridge to request OS-level permission
    const bridge = MacContactsBridge.getInstance();
    const status = await bridge.enable();

    // If the helper couldn't start, propagate as failure so the renderer's
    // toast and permission modal show a consistent error state instead of
    // "success with denied permission" (the pre-fix UX bug).
    if (status.error) {
      logger.error('[Service] Bridge returned error during enable:', {
        error: status.error,
        supported: status.supported,
      });
      return {
        success: false,
        error: status.error,
      };
    }

    const granted = status.authorized;

    logger.info('[Service] Bridge returned permission result:', {
      granted,
      supported: status.supported,
      connected: status.connected,
    });

    // Persist connection flag so we auto-reconnect on next startup
    if (granted) {
      await saveConnectionFlag(deps);
    }

    // Permission state changed — refresh status on next call
    hooks.invalidateStatusCache();

    return {
      success: true,
      data: { granted },
    };
  } catch (error) {
    logger.error('[Service] Failed to request permission:', {
      error: error as Error,
      message: (error as Error).message,
      stack: (error as Error).stack,
    });
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}
