// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync IPC Operations
 *
 * Type definitions for macContacts:* IPC channels handled by
 * src/plugins/apple-contacts/handlers/macContactHandlers.ts.
 *
 * Channel pattern: macContacts:${methodName}
 *
 * NOTE: The `appleSyncClient` MUST be created with case transforms DISABLED.
 * The backend zod schemas (integrationSchemas.ts) are `.strict()` and mix
 * snake_case (import/sync: `auto_deduplicate`, `batch_size`) with camelCase
 * (change handlers: `changeId`, `contactId`). Auto-transforming keys would
 * corrupt one side or the other. Callers must send keys verbatim.
 *
 * Architecture Correction — typed IPC client for Apple sync.
 */

import type { ServiceResult } from '../createIPCClient';

export type ApplePermission =
  'notDetermined' | 'restricted' | 'denied' | 'authorized';

export type AppleSyncStatusValue = 'pending' | 'synced' | 'conflict' | 'error';

export type AppleSyncDirection = 'to_apple' | 'from_apple' | 'bidirectional';

export type AppleConflictResolution =
  'prefer_local' | 'prefer_apple' | 'manual' | 'newest';

export interface AppleSyncStatus {
  connected: boolean;
  available: boolean;
  permission?: ApplePermission;
  canRequest?: boolean;
  lastSync?: string;
  contactCount?: number;
  sampleNames?: string[];
  reason?: string;
}

/**
 * Raw import/sync result shape — the backend returns mixed snake/camel keys
 * depending on the service path taken, so consumers must tolerate both.
 */
export interface AppleImportResult {
  total_processed?: number;
  totalProcessed?: number;
  created: number;
  updated: number;
  conflicts: number | unknown[];
  errors: number | string[];
  processing_time_ms?: number;
  processingTimeMs?: number;
  /**
   * Counts of raw values skipped because they failed format validation
   * (e.g. Exchange Legacy DNs in the email field). Optional for
   * backwards-compatibility with stored result snapshots that pre-date this.
   */
  skipped_contact_methods?: {
    invalid_emails: number;
    invalid_phones: number;
  };
}

export interface AppleSyncStateRaw {
  id: string;
  contact_id?: string;
  contactId?: string;
  contact_name?: string | null;
  contactName?: string | null;
  apple_identifier?: string;
  appleIdentifier?: string;
  last_synced?: string;
  lastSynced?: string;
  sync_status?: AppleSyncStatusValue;
  syncStatus?: AppleSyncStatusValue;
  sync_direction?: AppleSyncDirection;
  syncDirection?: AppleSyncDirection;
  metadata?: Record<string, unknown>;
}

export interface AppleWriteBackQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
  total_processed?: number;
}

/**
 * What one write-back drain reports (`AppleContactsWriteBack.
 * processWriteBackQueue`). Both `processWriteBackQueue` and
 * `retryFailedWriteBacks` return it verbatim, snake_case, because this client
 * applies no key transform (DW-257/DW-261). `halt_code` is the consent
 * refusal code, present only when a mid-drain consent re-check stopped the
 * batch.
 */
export interface AppleWriteBackDrainResult {
  processed: number;
  succeeded: number;
  failed: number;
  halt_code?: string;
}

/** Token state for the sync-health readout (Story 53.6, AC4). */
export type AppleSyncTokenState = 'present' | 'resync-pending';

/**
 * Minimal per-connector sync-health readout (Story 53.6, AC4 — seed of
 * UX-DR5). `lastSync` is display-only (never fed back into a sync decision).
 */
export interface AppleSyncHealth {
  lastSync: string | null;
  tokenState: AppleSyncTokenState;
  pendingConflicts: number;
  /** Poison items parked by the engine's failure-count cap (Story 53.7 AC5/Task 5.4). */
  quarantinedCount: number;
}

/**
 * Import / sync params — snake_case to match backend strict schema.
 */
export interface AppleImportParams {
  direction?: AppleSyncDirection;
  auto_deduplicate?: boolean;
  merge_duplicates?: boolean;
  batch_size?: number;
  conflict_resolution?: AppleConflictResolution;
  create_missing?: boolean;
  selected_contacts?: string[];
}

export interface AppleSyncParams {
  direction?: AppleSyncDirection;
  auto_deduplicate?: boolean;
  batch_size?: number;
  conflict_resolution?: AppleConflictResolution;
  create_missing?: boolean;
}

export interface AppleSetAutoSyncParams {
  enabled: boolean;
}

export interface AppleSetSyncIntervalParams {
  minutes: number;
}

/**
 * Apple Contacts Sync operations exposed on the `macContacts:*` namespace.
 * All handlers return ServiceResult-wrapped data from AppleContactsSyncService.
 */
export interface AppleSyncOperations {
  getStatus: () => Promise<ServiceResult<AppleSyncStatus>>;
  /** `AppleContactsSyncService.getPermissionStatus` returns `status`, not `permission` (no key transform on this client). */
  getPermissionStatus: () => Promise<
    ServiceResult<{ status: ApplePermission; canRequest: boolean }>
  >;
  requestPermission: () => Promise<ServiceResult<{ granted: boolean }>>;
  disconnect: () => Promise<ServiceResult<void>>;
  /**
   * DW-1326: opens System Settings › Privacy & Security › Contacts. Takes no
   * URL — main owns the address. Fails with `code` `UNSUPPORTED_PLATFORM`
   * off macOS or `OPEN_FAILED` when macOS refuses it.
   */
  openPrivacySettings: () => Promise<ServiceResult<void>>;

  import: (
    params?: AppleImportParams
  ) => Promise<ServiceResult<AppleImportResult>>;
  sync: (params?: AppleSyncParams) => Promise<ServiceResult<AppleImportResult>>;

  getSyncStates: (params?: {
    status?: AppleSyncStatusValue;
    direction?: AppleSyncDirection;
  }) => Promise<ServiceResult<AppleSyncStateRaw[]>>;
  resetAllImports: () => Promise<
    ServiceResult<{
      deleted_contacts?: number;
      deleted_sync_states?: number;
      deleted_orphan_companies?: number;
      removed?: number;
    }>
  >;
  deleteSyncState: (params: {
    syncStateId: string;
  }) => Promise<ServiceResult<void>>;

  setAutoSync: (params: AppleSetAutoSyncParams) => Promise<ServiceResult<void>>;
  setSyncInterval: (
    params: AppleSetSyncIntervalParams
  ) => Promise<ServiceResult<void>>;

  // Sync-health readout (Story 53.6, AC4)
  getSyncHealth: () => Promise<ServiceResult<AppleSyncHealth>>;

  // Write-back (Story 9.3)
  getWriteBackStatus: () => Promise<ServiceResult<AppleWriteBackQueueStats>>;
  processWriteBackQueue: (params?: {
    batch_size?: number;
  }) => Promise<ServiceResult<AppleWriteBackDrainResult>>;
  /** Re-pends failed rows under the retry cap, then drains the queue once. */
  retryFailedWriteBacks: () => Promise<
    ServiceResult<AppleWriteBackDrainResult>
  >;

  /**
   * Un-quarantine one poison item (`ident`) or every currently-quarantined
   * ident (omit `ident`) so the engine retries it (Story 53.7 Task 5.4).
   */
  retryQuarantined: (params?: {
    ident?: string;
  }) => Promise<ServiceResult<{ cleared: number }>>;
}
