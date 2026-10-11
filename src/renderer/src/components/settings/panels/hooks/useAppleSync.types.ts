// SPDX-License-Identifier: EUPL-1.2
/**
 * Types and pure count normalisers for {@link useAppleSync}.
 *
 * Split out of the hook to keep it under the 500-line file limit enforced by
 * `npm run check:components`. The hook re-exports everything here, so existing
 * `from './hooks/useAppleSync'` imports keep resolving unchanged.
 */

export interface SyncStatus {
  connected: boolean;
  available: boolean;
  permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
  canRequest?: boolean;
  lastSync?: string;
  contactCount?: number;
  sampleNames?: string[];
  reason?: string;
}

export interface ImportSummary {
  totalProcessed: number;
  created: number;
  updated: number;
  conflicts: number | unknown[];
  errors: number | string[];
  processingTimeMs?: number;
}

export interface SyncState {
  id: string;
  contactId?: string;
  contactName?: string | null;
  appleIdentifier: string;
  lastSynced: string;
  syncStatus: 'pending' | 'synced' | 'conflict' | 'error';
  syncDirection: 'to_apple' | 'from_apple' | 'bidirectional';
  metadata: Record<string, unknown>;
}

export interface WriteBackQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

/** Sync-health readout (Story 53.6, AC4 — seed of UX-DR5). Backend returns
 * snake_case (project convention); mapped to camelCase here for the UI. */
export interface SyncHealth {
  lastSync: string | null;
  tokenState: 'present' | 'resync-pending';
  pendingConflicts: number;
  /** Poison items parked by the engine's failure-count cap (Story 53.7 Task 5.4). */
  quarantinedCount: number;
}

export type ConflictPolicy =
  | 'prefer_personalflow'
  | 'prefer_apple'
  | 'always_ask';

export const conflictCount = (c: number | unknown[]): number =>
  typeof c === 'number' ? c : Array.isArray(c) ? c.length : 0;
export const errorCount = (e: number | string[]): number =>
  typeof e === 'number' ? e : Array.isArray(e) ? e.length : 0;

export type TranslateFunction = (
  key: string,
  opts?: Record<string, unknown>
) => string;

export interface UseAppleSyncReturn {
  // State
  status: SyncStatus | null;
  importing: boolean;
  showConfirmation: boolean;
  previewCount: number | null;
  syncStates: SyncState[];
  error: string | null;
  importSummary: ImportSummary | null;
  duplicateGroupCount: number | null;
  detectingDuplicates: boolean;
  writeBackEnabled: boolean;
  conflictPolicy: ConflictPolicy;
  queueStats: WriteBackQueueStats | null;
  processingQueue: boolean;
  autoSyncEnabled: boolean;
  syncIntervalMinutes: number;
  syncingAll: boolean;
  syncHealth: SyncHealth | null;
  retryingQuarantined: boolean;

  // Handlers
  setError: (error: string | null) => void;
  requestPermission: () => Promise<void>;
  openSystemSettings: () => void;
  startImport: () => void;
  cancelImport: () => void;
  importContacts: () => Promise<void>;
  syncAll: () => Promise<void>;
  handleAutoSyncToggle: () => Promise<void>;
  handleSyncIntervalChange: (minutes: number) => Promise<void>;
  handleWriteBackToggle: () => Promise<void>;
  handlePolicyChange: (policy: ConflictPolicy) => Promise<void>;
  processQueue: () => Promise<void>;
  retryFailed: () => Promise<void>;
  retryQuarantined: () => Promise<void>;
}
