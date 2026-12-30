// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Narrow service interface for the Mac Contacts (Apple Contacts) handler
 * factory functions.
 *
 * Replaces the previous `Services` (30+ field aggregate from
 * src/types/serviceManager.ts) used via `as unknown as Services` casts in
 * src/plugins/apple-contacts/index.ts. The narrow interface contains only the
 * fields the Mac Contacts handlers actually consume, so missing-field bugs
 * are caught at compile time instead of failing at runtime.
 *
 * If you add a field, update both this interface AND the
 * buildServicesAdapter() in src/plugins/apple-contacts/index.ts so they
 * stay in sync.
 */

import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AppleContactsSyncService } from '../services/AppleContactsSyncService';
import type { WriteBackQueueService } from '../services/WriteBackQueueService';
import type { AppleContactsAutoSyncScheduler } from '../services/AppleContactsAutoSyncScheduler';

export interface MacContactHandlerServices {
  /** Apple Contacts sync facade — getStatus/import/sync/disconnect/etc. */
  appleSyncService: AppleContactsSyncService | null;
  /** Write-back queue service — Story 9-3 (PersonalFLOW → macOS Contacts). */
  writeBackQueueService: WriteBackQueueService | null;
  /** Periodic auto-sync scheduler — Story 9-5; null when disabled. */
  autoSyncScheduler: AppleContactsAutoSyncScheduler | null;
  /** Settings service — used by setAutoSync handler to persist the flag. */
  kgSettingsService: SettingsService | null;
}

/**
 * Plugin callbacks the handlers fire after a state change. Not services, so
 * kept apart from {@link MacContactHandlerServices}.
 */
export interface MacContactHandlerHooks {
  /**
   * DW-262: called after `macContacts:requestPermission` reports the
   * Contacts permission granted, so the plugin starts the auto-sync poll and
   * the live watch mid-session. Fired without awaiting; must never reject.
   */
  onPermissionGranted?: () => Promise<void>;
  /**
   * DW-1326: opens a fixed system URL (the plugin context's
   * `electron.openExternalUrl`). Only `macContacts:openPrivacySettings`
   * calls it, always with the address pinned in main.
   */
  openSystemUrl?: (url: string) => Promise<void>;
}
