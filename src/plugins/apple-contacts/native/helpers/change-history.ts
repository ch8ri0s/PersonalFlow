// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Change-history wire types and payload mapping for the Swift ContactsHelper's
 * `getChanges` method.
 *
 * Field names are pinned to the helper's structs in
 * native/mac/ContactsHelper/Sources/main.swift (source of truth):
 * - request param is `token` (base64 archived CNChangeHistory token);
 *   no/empty token makes the helper perform a full sync
 * - response (`ChangeResult`) carries the NEW token in `token` (not
 *   `nextToken`), plus `full_sync`, `changes` (incremental events) and
 *   `contacts` (full-sync snapshot)
 */

import { logger } from '../../../../utils/logger';
import type { MacContactRecord } from '../MacContactsBridge.types';

/**
 * Single change event from the Swift helper's incremental sync path
 * (helper struct `ChangeEvent`).
 */
export interface MacContactsChangeEvent {
  type: 'add' | 'update' | 'delete';
  contact_id: string;
  contact?: MacContactRecord | null;
}

/** Raw `getChanges` response payload (helper struct `ChangeResult`). */
export interface HelperChangeResult {
  token?: string | null;
  full_sync: boolean;
  changes?: MacContactsChangeEvent[] | null;
  contacts?: MacContactRecord[] | null;
  token_size_bytes?: number | null;
}

/** Normalized change-fetch result consumed by MacContactsChangeDetector. */
export interface MacContactsChanges {
  /** Changed contacts (adds + updates), or the full snapshot on full sync. */
  contacts: MacContactRecord[];
  /** Apple identifiers of deleted contacts (incremental sync only). */
  deletes: string[];
  /** New change-history token to persist; absent when the fetch failed. */
  nextToken?: string;
  /** True when the helper performed a full O(contacts) scan. */
  fullSync: boolean;
}

/** Empty result used for unauthorized/failed fetches. */
export function emptyChanges(): MacContactsChanges {
  return { contacts: [], deletes: [], fullSync: false };
}

/**
 * Run a change fetch with expired-token recovery: if an incremental request
 * (with token) fails — expired/invalid token, `CNChangeHistoryFetchRequest`
 * unavailable on the OS — retry once WITHOUT a token so the helper answers
 * with a clean full resync. Token-less failures return an empty result.
 */
export async function fetchChangesWithFallback(options: {
  fetch: (sinceToken?: string) => Promise<MacContactsChanges>;
  sinceToken?: string;
}): Promise<MacContactsChanges> {
  const { fetch, sinceToken } = options;
  try {
    return await fetch(sinceToken);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!sinceToken) {
      logger.error('MacContactsBridge getChanges failed', { error: message });
      return emptyChanges();
    }
    logger.warn(
      'MacContactsBridge getChanges: incremental fetch failed (token may be expired) — falling back to full resync',
      { error: message }
    );
    try {
      return await fetch(undefined);
    } catch (fallbackError) {
      logger.error(
        'MacContactsBridge getChanges: full resync fallback failed',
        {
          error:
            fallbackError instanceof Error
              ? fallbackError.message
              : String(fallbackError),
        }
      );
      return emptyChanges();
    }
  }
}

/** Map the helper's raw `ChangeResult` payload to the normalized shape. */
export function parseHelperChangeResult(
  raw: HelperChangeResult | undefined
): MacContactsChanges {
  const contacts: MacContactRecord[] = [];
  const deletes: string[] = [];

  if (raw?.full_sync) {
    contacts.push(...(raw.contacts ?? []));
  } else {
    for (const event of raw?.changes ?? []) {
      if (event.type === 'delete') {
        deletes.push(event.contact_id);
      } else if (event.contact) {
        contacts.push(event.contact);
      }
    }
  }

  return {
    contacts,
    deletes,
    nextToken: raw?.token ?? undefined,
    fullSync: !!raw?.full_sync,
  };
}
