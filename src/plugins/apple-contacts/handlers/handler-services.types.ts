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
import type { MacContactsChangeService } from '../services/MacContactsChangeService';
import type { WriteBackQueueService } from '../services/WriteBackQueueService';
import type { ConflictDetectionService } from '../services/ConflictDetectionService';
import type { AppleContactsAutoSyncScheduler } from '../services/AppleContactsAutoSyncScheduler';

export interface MacContactHandlerServices {
  /** Apple Contacts sync facade — getStatus/import/sync/disconnect/etc. */
  appleSyncService: AppleContactsSyncService | null;
  /** Change-detection service — Story 9-2 (incoming changes from macOS). */
  macContactsChangeService: MacContactsChangeService | null;
  /** Write-back queue service — Story 9-3 (PersonalFLOW → macOS Contacts). */
  writeBackQueueService: WriteBackQueueService | null;
  /** Conflict-resolution service — Story 9-3 (concurrent edits). */
  conflictDetectionService: ConflictDetectionService | null;
  /** Periodic auto-sync scheduler — Story 9-5; null when disabled. */
  autoSyncScheduler: AppleContactsAutoSyncScheduler | null;
  /** Settings service — used by setAutoSync handler to persist the flag. */
  kgSettingsService: SettingsService | null;
}
