// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Drains the Apple Contacts write-back queue as part of the periodic
 * auto-sync tick.
 *
 * Before this, auto-sync only ever pulled Apple -> PersonalFLOW (via
 * `runAppleSyncOnce`) -- a queued contact edit only left the queue when a user
 * manually clicked "process write-back queue" in Settings. Sync was therefore
 * pull-only in practice, not the bidirectional behavior the
 * `macContacts.writeBackEnabled` setting implies once it's on.
 *
 * Post-reconciliation (Story 53.7): KG edit -> Apple writes are driven by the
 * engine tap (`AppleWriteBackTap`), which projects edits onto the 'apple'
 * source record for the SyncEngine to copy/delete. This drain keeps the 53.6
 * write-back queue transport (the engine's upload path) flushing on every
 * auto-sync pass; it is no longer fed by the retired queue edit-trigger.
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
