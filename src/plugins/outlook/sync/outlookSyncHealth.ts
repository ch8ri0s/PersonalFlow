// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook sync-health readout (Story 54.3) — read-only.
 *
 * Combines the host counters (`contactSync.getHealth`: last completed run,
 * stored cursor, open conflicts, quarantined items, photos pending) with what
 * only the plugin knows: how many folders its cursor holds a delta link for,
 * and the last resync it recorded under the `lastResync*` plugin settings
 * (`plugin.outlook.lastResyncAt` / `…Reason` / `…Source`).
 */
import type {
  PluginContactSyncAccess,
  PluginSettingsAccessor,
} from '../../core/types';
import {
  parseOutlookCursor,
  type OutlookResyncReason,
} from './OutlookSyncConnector';

/** Plugin setting keys (the host prefixes them with `plugin.outlook.`). */
export const OUTLOOK_LAST_RESYNC_AT_KEY = 'lastResyncAt';
export const OUTLOOK_LAST_RESYNC_REASON_KEY = 'lastResyncReason';
export const OUTLOOK_LAST_RESYNC_SOURCE_KEY = 'lastResyncSource';

/** snake_case readout (IPC payload of `outlook:getSyncHealth`). */
export interface OutlookSyncHealthData {
  last_completed_at: string | null;
  has_cursor: boolean;
  folders_with_delta_link: number;
  open_conflicts: number;
  quarantined: number;
  photos_pending: number;
  last_resync_at: string | null;
  last_resync_reason: OutlookResyncReason | null;
}

function isResyncReason(value: unknown): value is OutlookResyncReason {
  return value === 'token-expired' || value === 'folder-removed';
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Persist the resync a run just made (time is display-only). */
export async function recordOutlookResync(
  settings: PluginSettingsAccessor,
  source: string,
  reason: OutlookResyncReason,
  at: Date = new Date()
): Promise<void> {
  await settings.set(OUTLOOK_LAST_RESYNC_AT_KEY, at.toISOString());
  await settings.set(OUTLOOK_LAST_RESYNC_REASON_KEY, reason);
  await settings.set(OUTLOOK_LAST_RESYNC_SOURCE_KEY, source);
}

/** The last recorded resync of `source` (another account's is ignored). */
async function readLastResync(
  settings: PluginSettingsAccessor | null,
  source: string
): Promise<{ at: string | null; reason: OutlookResyncReason | null }> {
  if (!settings) return { at: null, reason: null };
  const recordedFor = asString(
    await settings.get(OUTLOOK_LAST_RESYNC_SOURCE_KEY)
  );
  if (recordedFor !== source) return { at: null, reason: null };
  const at = asString(await settings.get(OUTLOOK_LAST_RESYNC_AT_KEY));
  const reason = await settings.get(OUTLOOK_LAST_RESYNC_REASON_KEY);
  return { at, reason: isResyncReason(reason) ? reason : null };
}

/** Compose the readout for one connected account's source. */
export async function getOutlookSyncHealth(
  contactSync: Pick<PluginContactSyncAccess, 'getHealth'>,
  settings: PluginSettingsAccessor | null,
  source: string
): Promise<OutlookSyncHealthData> {
  const host = contactSync.getHealth(source);
  const cursor = parseOutlookCursor(host.cursor);
  const resync = await readLastResync(settings, source);
  return {
    last_completed_at: host.last_completed_at,
    has_cursor: cursor !== null,
    folders_with_delta_link: cursor ? Object.keys(cursor.folders).length : 0,
    open_conflicts: host.open_conflicts,
    quarantined: host.quarantined,
    photos_pending: host.photos_pending,
    last_resync_at: resync.at,
    last_resync_reason: resync.reason,
  };
}
