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
  /**
   * Story 53.7 Task 7.1: the engine's own "last fully successful run"
   * completion marker (`SyncCursorStore.loadLastCompletedAt()` — the
   * same source `getSyncHealth()`'s `last_sync` uses), NOT derived from
   * `apple_sync_state` rows. That table is frozen pre-cutover (Story 53.6
   * never writes it again), so deriving `lastSync` from it reported a stale
   * or (on a fresh post-cutover install) permanently-empty value.
   */
  getLastSyncCompletedAt: () => string | null | Promise<string | null>;
  /**
   * Story 62.4: whether the `mac_contacts` consent interlock currently
   * allows reading the live address book. Consulted at call time — never
   * cached here. When omitted (snapshot-shape unit tests), treated as
   * allow so existing lastSync tests still exercise the preview path.
   * Production always wires this to `checkMacContactsConsent() === 'allow'`.
   */
  mayReadAddressBook?: () => Promise<boolean>;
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
  const lastSync = await deps.getLastSyncCompletedAt();
  return lastSync ?? undefined;
}

/**
 * Decide whether `bridge.list()` may run. Fail closed: a thrown or
 * non-true verdict must not dump the address book after withdrawal
 * (Story 62.4 FR7 — Apple reads refuse once consent is withdrawn).
 */
async function canReadAddressBook(
  deps: StatusOperationsDeps
): Promise<boolean> {
  if (!deps.mayReadAddressBook) return true;
  try {
    return (await deps.mayReadAddressBook()) === true;
  } catch {
    return false;
  }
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

    // 62.5 leaves TCC + the connection flag in place on withdraw, so
    // `isConnected` stays true and the 62.6 blocked card can still paint.
    // The live address-book dump is a separate Apple *read* and must stop.
    const mayRead = isConnected && (await canReadAddressBook(deps));
    const { contactCount, sampleNames } = mayRead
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
