// SPDX-License-Identifier: EUPL-1.2
/**
 * The pure vdirsyncer decision table (Story 53.1, AC4), extracted from
 * `SyncEngine` so that file stays within the max-lines budget. Every function
 * decides purely from presence + opaque version/content-hash comparison,
 * NEVER from a wall clock (AC9). Split by presence quadrant to keep each
 * function within the cyclomatic-complexity budget.
 *
 * @module sync/syncDecisionTable
 */

import type { IdentState } from './syncEngineState';

/** The action the decision table picks for one ident. */
export type Decision =
  | 'COPY_REMOTE_TO_LOCAL'
  | 'COPY_LOCAL_TO_REMOTE'
  | 'DELETE_LOCAL'
  | 'DELETE_REMOTE'
  | 'REFRESH'
  | 'CONFLICT'
  | 'GC'
  | 'NONE';

/**
 * A decision that mutates one side (write/upload/delete). These are the only
 * outcomes that could silently overwrite an ident holding an unresolved
 * conflict, so `SyncEngine` holds them; REFRESH/CONFLICT/GC/NONE are safe.
 */
export function isOverwriteDecision(decision: Decision): boolean {
  return (
    decision === 'COPY_LOCAL_TO_REMOTE' ||
    decision === 'COPY_REMOTE_TO_LOCAL' ||
    decision === 'DELETE_LOCAL' ||
    decision === 'DELETE_REMOTE'
  );
}

/** Remote present, local absent (deleted or never seeded). */
function decideRemoteOnly(state: IdentState): Decision {
  if (state.remote.changed) return 'COPY_REMOTE_TO_LOCAL'; // modified beats stale delete
  if (state.basePresentLocal) return 'DELETE_REMOTE'; // propagate local deletion
  // Remote present-but-unchanged with no local ever recorded: the payload is
  // NOT in hand this run (the change is not in the delta), so we cannot seed
  // the local side. Leave it for a run that carries the payload. (Unreachable
  // via the engine's own writes, which always set both version stamps.)
  return 'NONE';
}

/** Local present, remote absent (deleted or never seeded). */
function decideLocalOnly(state: IdentState): Decision {
  if (state.local.changed) return 'COPY_LOCAL_TO_REMOTE'; // resurrection
  if (state.basePresentRemote) return 'DELETE_LOCAL'; // propagate remote deletion
  return 'COPY_LOCAL_TO_REMOTE'; // local-only item — seed remote
}

/** Both sides present now. */
function decideBothPresent(state: IdentState): Decision {
  const { remote, local } = state;
  if (!remote.changed && !local.changed) return 'REFRESH';
  if (remote.changed && !local.changed) return 'COPY_REMOTE_TO_LOCAL';
  if (!remote.changed && local.changed) return 'COPY_LOCAL_TO_REMOTE';
  // Both changed: converged content is a no-op; divergent content conflicts.
  if (remote.contentHash === local.contentHash) return 'REFRESH';
  return 'CONFLICT';
}

/**
 * The complete vdirsyncer decision table (AC4). A = remote, B = local. Pure:
 * decides purely from presence + version/content-hash comparison, never from
 * a wall clock (AC9).
 */
export function decide(state: IdentState): Decision {
  const { remote, local, base } = state;
  if (remote.present && local.present) return decideBothPresent(state);
  if (remote.present) return decideRemoteOnly(state);
  if (local.present) return decideLocalOnly(state);
  return base ? 'GC' : 'NONE'; // both absent
}
