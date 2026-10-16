// SPDX-License-Identifier: EUPL-1.2
/**
 * Outlook IPC Operations — Story 54.2 contact sync.
 *
 * Type definitions for the `outlook:sync` ("Sync now") and
 * `outlook:getSyncStatus` channels handled by
 * src/plugins/outlook/handlers/outlookHandlers.ts. The backend answers in
 * snake_case; `outlookClient` converts responses to camelCase at the bridge.
 */

import type { ServiceResult } from '../createIPCClient';

/** Why a sync did not run (a skip is not an error). */
export type OutlookSyncSkipReason = 'not_connected' | 'consent' | 'reauth';

export interface OutlookSyncCompleted {
  status: 'completed';
  applied: number;
  conflicts: number;
  skipped: number;
  failed: number;
  /**
   * An empty-side rail stopped the run (a side that had contacts suddenly
   * listed none, incremental sync or full re-walk); nothing was written.
   */
  aborted: boolean;
  /** Of `failed`, the items set aside this run: never retried automatically. */
  quarantinedNew: number;
}

export interface OutlookSyncSkipped {
  status: 'skipped';
  reason: OutlookSyncSkipReason;
}

export type OutlookSyncOutcome = OutlookSyncCompleted | OutlookSyncSkipped;

export interface OutlookSyncStatus {
  lastCompletedAt: string | null;
  inProgress: boolean;
}

/** Channel pattern: outlook:${methodName}. */
export interface OutlookOperations {
  sync: () => Promise<ServiceResult<OutlookSyncOutcome>>;
  getSyncStatus: () => Promise<ServiceResult<OutlookSyncStatus>>;
}
