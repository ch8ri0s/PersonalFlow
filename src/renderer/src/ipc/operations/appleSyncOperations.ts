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
  | 'notDetermined'
  | 'restricted'
  | 'denied'
  | 'authorized';

export type AppleSyncStatusValue = 'pending' | 'synced' | 'conflict' | 'error';

export type AppleSyncDirection = 'to_apple' | 'from_apple' | 'bidirectional';

export type AppleConflictResolution =
  | 'prefer_local'
  | 'prefer_apple'
  | 'manual'
  | 'newest';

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

export interface AppleDetectedChangeRaw {
  id: string;
  sync_state_id?: string;
  syncStateId?: string;
  contact_id?: string;
  contactId?: string;
  contact_name?: string;
  contactName?: string;
  change_type?: string;
  changeType?: string;
  field_diffs?: unknown[];
  fieldDiffs?: unknown[];
  status?: string;
  detected_at?: string;
  detectedAt?: string;
  resolved_at?: string;
  resolvedAt?: string;
}

export interface AppleChangeStats {
  pending: number;
  accepted: number;
  ignored: number;
  applied?: number;
  total?: number;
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

/** Change-detection params use camelCase to match backend strict schema. */
export interface AppleChangeIdParam {
  changeId: string;
}
export interface AppleContactIdParam {
  contactId: string;
}

/**
 * Apple Contacts Sync operations exposed on the `macContacts:*` namespace.
 * All handlers return ServiceResult-wrapped data from AppleContactsSyncService.
 */
export interface AppleSyncOperations {
  getStatus: () => Promise<ServiceResult<AppleSyncStatus>>;
  getPermissionStatus: () => Promise<
    ServiceResult<{ permission: ApplePermission }>
  >;
  requestPermission: () => Promise<ServiceResult<{ granted: boolean }>>;
  disconnect: () => Promise<ServiceResult<void>>;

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

  // Change detection (Epic 9-2)
  detectChanges: () => Promise<
    ServiceResult<{ total: number; changes: AppleDetectedChangeRaw[] }>
  >;
  getDetectedChanges: () => Promise<ServiceResult<AppleDetectedChangeRaw[]>>;
  acceptChange: (params: AppleChangeIdParam) => Promise<ServiceResult<void>>;
  ignoreChange: (params: AppleChangeIdParam) => Promise<ServiceResult<void>>;
  acceptAllChanges: (
    params: AppleContactIdParam
  ) => Promise<ServiceResult<{ accepted: number }>>;
  getChangeStats: () => Promise<ServiceResult<AppleChangeStats>>;

  // Write-back (Story 9.3)
  getWriteBackStatus: () => Promise<ServiceResult<AppleWriteBackQueueStats>>;
  processWriteBackQueue: (params?: {
    batch_size?: number;
  }) => Promise<
    ServiceResult<{ completed?: number; total_processed?: number }>
  >;
  retryFailedWriteBacks: () => Promise<ServiceResult<{ retried: number }>>;
}
