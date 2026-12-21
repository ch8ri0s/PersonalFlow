// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings reads/writes behind {@link useAppleSync}.
 *
 * Plain async functions rather than hooks: they touch only the settings IPC
 * client, never React state, so they are callable and testable on their own.
 * Split out to keep the hook under the 500-line file limit enforced by
 * `npm run check:components`.
 */
import { settingsClient } from '../../../../ipc/clients';
import { logger } from '../../../../utils/logger';
import { conflictCount, errorCount } from './useAppleSync.types';
import type { ImportSummary } from './useAppleSync.types';

/**
 * @returns the persisted flag, or null when unset/unreadable so the caller
 * keeps its current value rather than clobbering it with a default.
 */
export async function fetchAutoSyncEnabled(): Promise<boolean | null> {
  try {
    const result = await settingsClient.get({
      key: 'macContacts.autoSyncEnabled',
    });
    if (result.success && result.data !== null && result.data !== undefined) {
      return !!result.data;
    }
  } catch (err) {
    logger.error('Failed to load auto-sync setting:', { error: err });
  }
  return null;
}

/** @returns the persisted interval, or null when unset/invalid/unreadable. */
export async function fetchSyncIntervalMinutes(): Promise<number | null> {
  try {
    const result = await settingsClient.get({
      key: 'macContacts.syncIntervalMinutes',
    });
    if (result.success && typeof result.data === 'number' && result.data > 0) {
      return result.data;
    }
  } catch (err) {
    logger.error('Failed to load sync interval setting:', { error: err });
  }
  return null;
}

/** Records the outcome of the most recent import for the settings readout. */
export async function persistImportStats(
  summary: ImportSummary
): Promise<void> {
  const now = new Date().toISOString();
  await Promise.all([
    settingsClient.update({
      key: 'macContacts.lastImportAt',
      value: now,
    }),
    settingsClient.update({
      key: 'macContacts.lastImportStats',
      value: JSON.stringify({
        created: summary.created,
        updated: summary.updated,
        conflicts: conflictCount(summary.conflicts),
        errors: errorCount(summary.errors),
      }),
    }),
  ]);
}
