// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Drains the Apple Contacts write-back queue as part of the periodic
 * auto-sync tick.
 *
 * Before this, auto-sync only ever pulled Apple -> PersonalFLOW (via
 * `runAppleSyncOnce`) -- a contact edit made inside PersonalFLOW got queued
 * (once `ContactWriteBackTrigger` was wired up) but only left the queue when
 * a user manually clicked "process write-back queue" in Settings. Sync was
 * therefore pull-only in practice, not the bidirectional behavior the
 * `macContacts.writeBackEnabled` setting implies once it's on.
 *
 * @module plugins/apple-contacts/services/AutoSyncWriteBackDrain
 */

import { logger } from '../../../utils/logger';

export interface AutoSyncWriteBackDrainDeps {
  settingsService: {
    getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  };
  appleSyncService: {
    processWriteBackQueue(): Promise<{ success: boolean; error?: string }>;
  };
}

/**
 * Push any queued local edits back to Apple Contacts, but only when the user
 * has write-back enabled. Never throws -- called from the auto-sync tick,
 * which must keep polling regardless of a drain failure.
 */
export async function drainWriteBackQueueIfEnabled(
  deps: AutoSyncWriteBackDrainDeps
): Promise<void> {
  try {
    const enabledResult = await deps.settingsService.getSetting(
      'macContacts.writeBackEnabled'
    );
    if (!(enabledResult.success === true && enabledResult.data === true)) {
      return;
    }

    const result = await deps.appleSyncService.processWriteBackQueue();
    if (!result.success) {
      logger.warn('Auto-sync: write-back queue drain failed', {
        error: result.error,
      });
    }
  } catch (error) {
    logger.error('Auto-sync: error draining write-back queue', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
