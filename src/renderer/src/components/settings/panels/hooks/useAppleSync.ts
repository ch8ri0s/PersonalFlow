// SPDX-License-Identifier: EUPL-1.2
/**
 * useAppleSync — Custom hook for Apple Contacts sync state and handlers
 * Extracted from AppleContactsSyncPanel to reduce component complexity
 */

import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../../utils/logger';
import { useToast } from '../../../../hooks/app/useToast';
import { settingsClient, duplicateDirectClient } from '../../../../ipc/clients';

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

export type ConflictPolicy =
  | 'prefer_personalflow'
  | 'prefer_apple'
  | 'always_ask';

export const conflictCount = (c: number | unknown[]): number =>
  typeof c === 'number' ? c : Array.isArray(c) ? c.length : 0;
export const errorCount = (e: number | string[]): number =>
  typeof e === 'number' ? e : Array.isArray(e) ? e.length : 0;

type TranslateFunction = (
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
  syncingAll: boolean;

  // Handlers
  setError: (error: string | null) => void;
  requestPermission: () => Promise<void>;
  openSystemSettings: () => void;
  startImport: () => void;
  cancelImport: () => void;
  importContacts: () => Promise<void>;
  syncAll: () => Promise<void>;
  handleAutoSyncToggle: () => Promise<void>;
  handleWriteBackToggle: () => Promise<void>;
  handlePolicyChange: (policy: ConflictPolicy) => Promise<void>;
  processQueue: () => Promise<void>;
  retryFailed: () => Promise<void>;
}

export function useAppleSync(t: TranslateFunction): UseAppleSyncReturn {
  const toast = useToast();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [importing, setImporting] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [syncStates, setSyncStates] = useState<SyncState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(
    null
  );
  const [duplicateGroupCount, setDuplicateGroupCount] = useState<number | null>(
    null
  );
  const [detectingDuplicates, setDetectingDuplicates] = useState(false);

  // Write-back state (Story 9.3)
  const [writeBackEnabled, setWriteBackEnabled] = useState(false);
  const [conflictPolicy, setConflictPolicy] =
    useState<ConflictPolicy>('always_ask');
  const [queueStats, setQueueStats] = useState<WriteBackQueueStats | null>(
    null
  );
  const [processingQueue, setProcessingQueue] = useState(false);

  // Auto-sync state (Story 9-5)
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);

  // Full sync state (Story 9-7)
  const [syncingAll, setSyncingAll] = useState(false);

  // --- Data loaders ---

  const loadAutoSyncSetting = useCallback(async () => {
    try {
      const result = await settingsClient.get({
        key: 'macContacts.autoSyncEnabled',
      });
      if (result.success && result.data?.value !== undefined) {
        setAutoSyncEnabled(!!result.data.value);
      }
    } catch (err) {
      logger.error('Failed to load auto-sync setting:', { error: err });
    }
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:getStatus', {});
      if (result.success) {
        setStatus(result.data);
      } else {
        setError(
          result.error || t('settings.integrations.macContacts.statusError')
        );
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [t]);

  const loadSyncStates = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:getSyncStates', {});
      if (result.success) {
        const states = (result.data || []).map(
          (s: Record<string, unknown>) => ({
            id: s.id,
            contactId: s.contact_id ?? s.contactId,
            contactName: s.contact_name ?? s.contactName ?? null,
            appleIdentifier: s.apple_identifier ?? s.appleIdentifier,
            lastSynced: s.last_synced ?? s.lastSynced,
            syncStatus: s.sync_status ?? s.syncStatus,
            syncDirection: s.sync_direction ?? s.syncDirection,
            metadata: s.metadata ?? {},
          })
        ) as SyncState[];
        setSyncStates(states);
      }
    } catch (err) {
      logger.error('Failed to load sync states:', { error: err });
    }
  }, []);

  const loadWriteBackStatus = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        'macContacts:getWriteBackStatus',
        {}
      );
      if (result.success && result.data) {
        setQueueStats(result.data);
      }
    } catch (err) {
      logger.error('Failed to load write-back status:', { error: err });
    }
  }, []);

  const loadWriteBackSettings = useCallback(async () => {
    try {
      const enabledResult = await settingsClient.get({
        key: 'macContacts.writeBackEnabled',
      });
      if (enabledResult.success && enabledResult.data !== undefined) {
        setWriteBackEnabled(!!enabledResult.data.value);
      }

      const policyResult = await settingsClient.get({
        key: 'macContacts.conflictResolutionPolicy',
      });
      if (policyResult.success && policyResult.data !== undefined) {
        setConflictPolicy(policyResult.data.value as ConflictPolicy);
      }
    } catch (err) {
      logger.error('Failed to load write-back settings:', { error: err });
    }
  }, []);

  // --- Initial load ---

  useEffect(() => {
    loadStatus();
    loadSyncStates();
    loadWriteBackStatus();
    loadWriteBackSettings();
    loadAutoSyncSetting();
  }, [
    loadStatus,
    loadSyncStates,
    loadWriteBackStatus,
    loadWriteBackSettings,
    loadAutoSyncSetting,
  ]);

  // --- Shared helper ---

  const persistImportStats = useCallback(async (summary: ImportSummary) => {
    const now = new Date().toISOString();
    await Promise.all([
      settingsClient.update({
        key: 'macContacts.lastImportAt',
        value: now,
      }),
      settingsClient.update({
        key: 'macContacts.lastImportStats',
        value: JSON.stringify({
          created: summary.created,
          updated: summary.updated,
          conflicts: conflictCount(summary.conflicts),
          errors: errorCount(summary.errors),
        }),
      }),
    ]);
  }, []);

  // --- Handlers ---

  const requestPermission = async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        'macContacts:requestPermission',
        {}
      );
      if (result.success) {
        await loadStatus();
      } else {
        setError(
          result.error ||
            t('settings.integrations.macContacts.permissionFailed')
        );
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const openSystemSettings = () => {
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    window.kg.invoke('system:openExternal', {
      url: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts',
    });
  };

  const startImport = () => {
    setError(null);
    setImportSummary(null);
    setPreviewCount(status?.contactCount ?? null);
    setShowConfirmation(true);
  };

  const cancelImport = () => {
    setShowConfirmation(false);
    setPreviewCount(null);
  };

  const importContacts = async () => {
    setShowConfirmation(false);
    setImporting(true);
    setError(null);
    setImportSummary(null);

    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:import', {
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      if (result.success && result.data) {
        const d = result.data;
        const summary: ImportSummary = {
          totalProcessed: d.total_processed ?? d.totalProcessed,
          created: d.created ?? 0,
          updated: d.updated ?? 0,
          conflicts: d.conflicts ?? 0,
          errors: d.errors ?? 0,
          processingTimeMs: d.processing_time_ms ?? d.processingTimeMs,
        };
        setImportSummary(summary);

        // Persist import stats (Story 9-5, Task 7)
        try {
          await persistImportStats(summary);
        } catch (settingsErr) {
          logger.error('Failed to save import stats:', { error: settingsErr });
        }

        await loadSyncStates();
        await loadStatus();

        // Auto-trigger dedup pipeline to get accurate group count
        if (conflictCount(summary.conflicts) > 0) {
          setDetectingDuplicates(true);
          try {
            const dedupResult = await duplicateDirectClient.findAll({
              entityType: 'Contact',
            });
            if (dedupResult.success && dedupResult.data) {
              setDuplicateGroupCount(
                (dedupResult.data as any).total_groups ?? 0
              );
            }
          } catch (dedupErr) {
            logger.warn('Post-import dedup detection failed:', {
              error: dedupErr,
            });
          } finally {
            setDetectingDuplicates(false);
          }
        }
      } else {
        setError(
          result.error || t('settings.integrations.macContacts.importFailed')
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const syncAll = useCallback(async () => {
    setSyncingAll(true);
    setError(null);
    setImportSummary(null);

    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:sync', {
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      if (result.success && result.data) {
        const d = result.data;
        const summary: ImportSummary = {
          totalProcessed: d.total_processed ?? d.totalProcessed,
          created: d.created ?? 0,
          updated: d.updated ?? 0,
          conflicts: d.conflicts ?? 0,
          errors: d.errors ?? 0,
          processingTimeMs: d.processing_time_ms ?? d.processingTimeMs,
        };
        setImportSummary(summary);

        try {
          await persistImportStats(summary);
        } catch (settingsErr) {
          logger.error('Failed to save sync stats:', { error: settingsErr });
        }

        await loadSyncStates();
      } else {
        setError(
          result.error || t('settings.integrations.macContacts.importFailed')
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : typeof err === 'string'
            ? err
            : t('settings.integrations.macContacts.importFailed');
      setError(message);
    } finally {
      setSyncingAll(false);
    }
  }, [persistImportStats, loadSyncStates, t]);

  const handleAutoSyncToggle = async () => {
    const newValue = !autoSyncEnabled;
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('macContacts:setAutoSync', {
        enabled: newValue,
      });
      setAutoSyncEnabled(newValue);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleWriteBackToggle = async () => {
    const newValue = !writeBackEnabled;
    const result = await settingsClient.update({
      key: 'macContacts.writeBackEnabled',
      value: newValue,
    });
    if (
      result &&
      typeof result === 'object' &&
      'success' in result &&
      !result.success
    ) {
      setError(String((result as any).error || 'Settings update failed'));
    } else {
      setWriteBackEnabled(newValue);
    }
  };

  const handlePolicyChange = async (policy: ConflictPolicy) => {
    const result = await settingsClient.update({
      key: 'macContacts.conflictResolutionPolicy',
      value: policy,
    });
    if (
      result &&
      typeof result === 'object' &&
      'success' in result &&
      !result.success
    ) {
      setError(String((result as any).error || 'Settings update failed'));
    } else {
      setConflictPolicy(policy);
    }
  };

  const processQueue = async () => {
    setProcessingQueue(true);
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke(
        'macContacts:processWriteBackQueue',
        {}
      );
      await loadWriteBackStatus();
      const count =
        result?.data?.completed ?? result?.data?.total_processed ?? 0;
      toast.success(
        t('settings.integrations.macContacts.writeBack.syncSuccess', { count })
      );
    } catch (err) {
      setError((err as Error).message);
      toast.error(t('settings.integrations.macContacts.writeBack.syncError'), {
        description: (err as Error).message,
      });
    } finally {
      setProcessingQueue(false);
    }
  };

  const retryFailed = async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('macContacts:retryFailedWriteBacks', {});
      await loadWriteBackStatus();
      toast.success(
        t('settings.integrations.macContacts.writeBack.retrySuccess')
      );
    } catch (err) {
      setError((err as Error).message);
      toast.error(t('settings.integrations.macContacts.writeBack.retryError'), {
        description: (err as Error).message,
      });
    }
  };

  return {
    status,
    importing,
    showConfirmation,
    previewCount,
    syncStates,
    error,
    importSummary,
    duplicateGroupCount,
    detectingDuplicates,
    writeBackEnabled,
    conflictPolicy,
    queueStats,
    processingQueue,
    autoSyncEnabled,
    syncingAll,
    setError,
    requestPermission,
    openSystemSettings,
    startImport,
    cancelImport,
    importContacts,
    syncAll,
    handleAutoSyncToggle,
    handleWriteBackToggle,
    handlePolicyChange,
    processQueue,
    retryFailed,
  };
}
