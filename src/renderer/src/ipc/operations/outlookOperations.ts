// SPDX-License-Identifier: EUPL-1.2
/**
 * Outlook IPC Operations — Story 54.2 contact sync, Story 54.3 sync health.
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

/** Why the last full re-walk happened. */
export type OutlookResyncReason = 'token-expired' | 'folder-removed';

/** Read-only sync health of the connected account (Story 54.3). */
export interface OutlookSyncHealth {
  lastCompletedAt: string | null;
  hasCursor: boolean;
  foldersWithDeltaLink: number;
  openConflicts: number;
  quarantined: number;
  photosPending: number;
  lastResyncAt: string | null;
  lastResyncReason: OutlookResyncReason | null;
}

/** `code` of a run blocked because Outlook listed no contacts at all. */
export const OUTLOOK_EMPTY_LISTING_CODE = 'OUTLOOK_EMPTY_LISTING';

/** The Microsoft app registration the user enters when approving the sync. */
export interface OutlookAppRegistrationParams {
  clientId: string;
  /** Tenant ID or domain; omitted means any Microsoft account. */
  tenant?: string;
}

/** The app registration in use; the id is present only when user-entered. */
export interface OutlookAppRegistrationInfo {
  clientIdSource: 'user' | 'build' | null;
  clientId?: string;
  tenant?: string;
}

/** Channel pattern: outlook:${methodName}. */
export interface OutlookOperations {
  getAppRegistration: () => Promise<ServiceResult<OutlookAppRegistrationInfo>>;
  /** Keep the Microsoft application (client) id used to sign in. */
  setAppRegistration: (
    params: OutlookAppRegistrationParams
  ) => Promise<ServiceResult<{ clientIdSource: 'user' | 'build' }>>;
  sync: () => Promise<ServiceResult<OutlookSyncOutcome>>;
  getSyncStatus: () => Promise<ServiceResult<OutlookSyncStatus>>;
  /** `data` is null when no account is connected. */
  getSyncHealth: () => Promise<ServiceResult<OutlookSyncHealth | null>>;
}
