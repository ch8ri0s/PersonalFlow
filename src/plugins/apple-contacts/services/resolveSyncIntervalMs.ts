// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Resolves the auto-sync poll cadence from the persisted
 * macContacts.syncIntervalMinutes setting, converted to milliseconds.
 *
 * @module plugins/apple-contacts/services/resolveSyncIntervalMs
 */

/** Fallback cadence when the setting is unset or invalid -- mirrors the
 * scheduler's own pre-wiring default. */
export const DEFAULT_SYNC_INTERVAL_MS = 300_000; // 5 minutes

const MINUTES_TO_MS = 60_000;

export interface ResolveSyncIntervalDeps {
  settingsService: {
    getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  };
}

/**
 * Reads macContacts.syncIntervalMinutes and converts it to milliseconds,
 * falling back to DEFAULT_SYNC_INTERVAL_MS when unset, non-numeric, or
 * non-positive. Never throws.
 */
export async function resolveSyncIntervalMs(
  deps: ResolveSyncIntervalDeps
): Promise<number> {
  try {
    const result = await deps.settingsService.getSetting(
      'macContacts.syncIntervalMinutes'
    );
    if (
      result.success &&
      typeof result.data === 'number' &&
      Number.isFinite(result.data) &&
      result.data > 0
    ) {
      return result.data * MINUTES_TO_MS;
    }
  } catch {
    // fall through to default
  }
  return DEFAULT_SYNC_INTERVAL_MS;
}
