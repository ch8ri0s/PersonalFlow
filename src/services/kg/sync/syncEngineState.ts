// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure per-ident state computation for the SyncEngine (Story 53.1). Extracted
 * from `SyncEngine.ts` so that file stays within the max-lines budget — the
 * same split convention as `syncDecisionTable.ts` and `contentHash.ts`. Every
 * function here is side-effect-free: it maps a base snapshot row + a remote
 * event + a local record into the `IdentState` the decision table consumes.
 *
 * @module sync/syncEngineState
 */

import { contentHash, isChanged } from './contentHash';
import type { SideStamp } from './contentHash';
import type {
  ConnectorEvent,
  LocalRecord,
  LocalStore,
  RawRecord,
  SyncConnector,
  SyncStatusRow,
} from './SyncConnector.types';

/** Current state of one side (remote or local) for a single ident. */
export interface SideState {
  present: boolean;
  changed: boolean;
  contentHash: string | null;
  version: string | null;
  payload: RawRecord | null;
}

/** Remote adds a locator ref on top of the common side state. */
export interface RemoteState extends SideState {
  ref: string | null;
  /**
   * A created/updated event arrived without a payload (connector-contract
   * violation). Set so `applyItem` fails the item loudly instead of
   * synthesizing a stub that would overwrite a full local record.
   */
  invalid?: boolean;
}

/** Everything the decision table needs for one ident. */
export interface IdentState {
  ident: string;
  base: SyncStatusRow | null;
  basePresentRemote: boolean;
  basePresentLocal: boolean;
  remote: RemoteState;
  local: SideState;
}

/** Byte-stable ident ordering for deterministic runs. */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function rowsEqual(a: SyncStatusRow, b: SyncStatusRow): boolean {
  return (
    a.source === b.source &&
    a.ident === b.ident &&
    a.remote_ref === b.remote_ref &&
    a.remote_version === b.remote_version &&
    a.local_version === b.local_version &&
    a.content_hash_remote === b.content_hash_remote &&
    a.content_hash_local === b.content_hash_local &&
    a.tombstoned_at === b.tombstoned_at
  );
}

/** Coalesce a connector's delta feed into a per-ident map (last event wins). */
export async function drainRemote(
  connector: SyncConnector
): Promise<Map<string, ConnectorEvent>> {
  const events = new Map<string, ConnectorEvent>();
  for await (const event of connector.listChanges()) {
    events.set(event.ident, event);
  }
  return events;
}

/** Materialize the full local listing into a per-ident map. */
export async function listLocal(
  localStore: LocalStore
): Promise<Map<string, LocalRecord>> {
  const records = await localStore.list();
  const map = new Map<string, LocalRecord>();
  for (const record of records) map.set(record.ident, record);
  return map;
}

interface BuildArgs {
  ident: string;
  base: SyncStatusRow | null;
  event: ConnectorEvent | undefined;
  local: LocalRecord | undefined;
  isFullResync: boolean;
}

/** Compute the remote + local side states for one ident against the base. */
export function buildIdentState(args: BuildArgs): IdentState {
  const { ident, base, event, local, isFullResync } = args;

  const basePresentRemote =
    base !== null &&
    base.tombstoned_at === null &&
    base.remote_version !== null;
  const basePresentLocal =
    base !== null && base.tombstoned_at === null && base.local_version !== null;

  const remote = buildRemoteState({
    base,
    event,
    basePresentRemote,
    isFullResync,
  });
  const localState = buildLocalState({ base, local, basePresentLocal });

  return {
    ident,
    base,
    basePresentRemote,
    basePresentLocal,
    remote,
    local: localState,
  };
}

/** Base remote stamp, or null when the base is absent/tombstoned (new item). */
function baseRemoteStamp(base: SyncStatusRow | null): SideStamp | null {
  if (base?.tombstoned_at !== null) return null;
  return {
    version: base.remote_version,
    contentHash: base.content_hash_remote,
  };
}

/** Base local stamp, or null when the base is absent/tombstoned (new item). */
function baseLocalStamp(base: SyncStatusRow | null): SideStamp | null {
  if (base?.tombstoned_at !== null) return null;
  return { version: base.local_version, contentHash: base.content_hash_local };
}

/** Remote side state for a created/updated event carrying a payload. */
function remoteFromEvent(
  event: ConnectorEvent,
  base: SyncStatusRow | null
): RemoteState {
  // A created/updated event MUST carry a payload (SyncConnector contract). A
  // missing one is a connector bug: synthesizing `{ ident }` would hash as
  // real content and, once treated as "changed", COPY_REMOTE_TO_LOCAL would
  // overwrite a full local record with a near-empty stub. Flag it invalid and
  // mirror base (no phantom change); `applyItem` fails the item loudly so the
  // cursor holds and it retries, rather than losing local data.
  if (event.payload == null) {
    return {
      present: true,
      changed: false,
      contentHash: base?.content_hash_remote ?? null,
      version: event.remoteVersion ?? base?.remote_version ?? null,
      ref: event.remoteRef ?? base?.remote_ref ?? null,
      payload: null,
      invalid: true,
    };
  }
  const payload = event.payload;
  const hash = contentHash(payload);
  const version = event.remoteVersion ?? null;
  return {
    present: true,
    changed: isChanged(baseRemoteStamp(base), { version, contentHash: hash }),
    contentHash: hash,
    version,
    ref: event.remoteRef ?? base?.remote_ref ?? null,
    payload,
  };
}

function buildRemoteState(args: {
  base: SyncStatusRow | null;
  event: ConnectorEvent | undefined;
  basePresentRemote: boolean;
  isFullResync: boolean;
}): RemoteState {
  const { base, event, basePresentRemote, isFullResync } = args;

  if (event?.kind === 'deleted') {
    return {
      present: false,
      changed: basePresentRemote, // a delete is a change iff it was present
      contentHash: null,
      version: null,
      ref: null,
      payload: null,
    };
  }

  if (event) return remoteFromEvent(event, base);

  // No event this run. During a resync-from-empty-token/DropEverything run
  // (AC4/AC5), the connector's stream is an AUTHORITATIVE full listing: a
  // previously-synced ident the fresh enumeration does not reassert is
  // GONE, not merely unreported -- guarded mark-and-sweep (only idents this
  // source's base snapshot claims to own are ever swept). If this marks EVERY
  // remote ident gone, SyncEngine.checkStorageEmpty aborts the run before
  // any of it applies, unless the connector confirms the emptiness (DW-46).
  // Outside a resync, absence of an event means "no change" and the remote
  // side mirrors base.
  if (isFullResync && basePresentRemote) {
    return {
      present: false,
      changed: true,
      contentHash: null,
      version: null,
      ref: null,
      payload: null,
    };
  }

  // No event: the remote side equals the base snapshot (unchanged).
  return {
    present: basePresentRemote,
    changed: false,
    contentHash: base?.content_hash_remote ?? null,
    version: base?.remote_version ?? null,
    ref: base?.remote_ref ?? null,
    payload: null,
  };
}

function buildLocalState(args: {
  base: SyncStatusRow | null;
  local: LocalRecord | undefined;
  basePresentLocal: boolean;
}): SideState {
  const { base, local, basePresentLocal } = args;

  if (local) {
    const hash = contentHash(local.payload);
    const version = local.version ?? null;
    return {
      present: true,
      changed: isChanged(baseLocalStamp(base), { version, contentHash: hash }),
      contentHash: hash,
      version,
      payload: local.payload,
    };
  }

  // Absent now: a change iff it was present in the base snapshot (deletion).
  return {
    present: false,
    changed: basePresentLocal,
    contentHash: null,
    version: null,
    payload: null,
  };
}

/** Count base rows present per side (tombstoned rows count as absent). */
export function countBasePresent(rows: SyncStatusRow[]): {
  remote: number;
  local: number;
} {
  let remote = 0;
  let local = 0;
  for (const row of rows) {
    if (row.tombstoned_at !== null) continue;
    if (row.remote_version !== null) remote += 1;
    if (row.local_version !== null) local += 1;
  }
  return { remote, local };
}

/** Count currently-present items per side across all ident states. */
export function countStatesPresent(states: Map<string, IdentState>): {
  remote: number;
  local: number;
} {
  let remote = 0;
  let local = 0;
  for (const state of states.values()) {
    if (state.remote.present) remote += 1;
    if (state.local.present) local += 1;
  }
  return { remote, local };
}
