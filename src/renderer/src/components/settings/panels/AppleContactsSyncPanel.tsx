// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function, complexity -- Complex sync UI with multiple states; extraction planned */
/**
 * Apple Contacts Sync Panel
 * UI for managing Apple Contacts synchronization
 * Story 9-1: Enhanced import with progress, summary, and permission recovery
 */

import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { useTranslation } from '../../../hooks';
import { useToast } from '../../../hooks/app/useToast';
import { WriteBackSettings } from './WriteBackSettings';

interface SyncStatus {
  connected: boolean;
  available: boolean;
  permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
  canRequest?: boolean;
  lastSync?: string;
  contactCount?: number;
  sampleNames?: string[];
  reason?: string;
}

interface ImportSummary {
  totalProcessed: number;
  created: number;
  updated: number;
  conflicts: number | unknown[];
  errors: number | string[];
  processingTimeMs?: number;
}

interface SyncState {
  id: string;
  contactId?: string;
  contactName?: string | null;
  appleIdentifier: string;
  lastSynced: string;
  syncStatus: 'pending' | 'synced' | 'conflict' | 'error';
  syncDirection: 'to_apple' | 'from_apple' | 'bidirectional';
  metadata: Record<string, unknown>;
}

interface WriteBackQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

type ConflictPolicy = 'prefer_personalflow' | 'prefer_apple' | 'always_ask';

const conflictCount = (c: number | unknown[]) =>
  typeof c === 'number' ? c : Array.isArray(c) ? c.length : 0;
const errorCount = (e: number | string[]) =>
  typeof e === 'number' ? e : Array.isArray(e) ? e.length : 0;

export const AppleContactsSyncPanel: React.FC = () => {
  const { t } = useTranslation();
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

  const loadAutoSyncSetting = useCallback(async () => {
    try {
      const result = await window.kg.invoke('kg:settings:get', {
        key: 'macContacts.autoSyncEnabled',
      });
      if (result.success && result.data?.value !== undefined) {
        setAutoSyncEnabled(!!result.data.value);
      }
    } catch (err) {
      logger.error('Failed to load auto-sync setting:', { error: err });
    }
  }, []);

  const handleAutoSyncToggle = async () => {
    const newValue = !autoSyncEnabled;
    try {
      await window.kg.invoke('macContacts:setAutoSync', {
        enabled: newValue,
      });
      setAutoSyncEnabled(newValue);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const loadStatus = useCallback(async () => {
    try {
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
      const enabledResult = await window.kg.invoke('kg:settings:get', {
        key: 'macContacts.writeBackEnabled',
      });
      if (enabledResult.success && enabledResult.data !== undefined) {
        setWriteBackEnabled(!!enabledResult.data.value);
      }

      const policyResult = await window.kg.invoke('kg:settings:get', {
        key: 'macContacts.conflictResolutionPolicy',
      });
      if (policyResult.success && policyResult.data !== undefined) {
        setConflictPolicy(policyResult.data.value as ConflictPolicy);
      }
    } catch (err) {
      logger.error('Failed to load write-back settings:', { error: err });
    }
  }, []);

  const handleWriteBackToggle = async () => {
    const newValue = !writeBackEnabled;
    try {
      await window.kg.invoke('kg:settings:update', {
        key: 'macContacts.writeBackEnabled',
        value: newValue,
      });
      setWriteBackEnabled(newValue);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handlePolicyChange = async (policy: ConflictPolicy) => {
    try {
      await window.kg.invoke('kg:settings:update', {
        key: 'macContacts.conflictResolutionPolicy',
        value: policy,
      });
      setConflictPolicy(policy);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const processQueue = async () => {
    setProcessingQueue(true);
    try {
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

  const requestPermission = async () => {
    try {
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

  // Shared helper: persist import/sync stats to settings (Story 9-5, 9-7)
  const persistImportStats = useCallback(async (summary: ImportSummary) => {
    const now = new Date().toISOString();
    await Promise.all([
      window.kg.invoke('kg:settings:update', {
        key: 'macContacts.lastImportAt',
        value: now,
      }),
      window.kg.invoke('kg:settings:update', {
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

  // Story 9-7: Full re-sync handler — re-processes all Apple Contacts post-import
  const syncAll = useCallback(async () => {
    setSyncingAll(true);
    setError(null);
    setImportSummary(null);

    try {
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
      setError(
        (err as Error).message ||
          t('settings.integrations.macContacts.importFailed')
      );
    } finally {
      setSyncingAll(false);
    }
  }, [persistImportStats, loadSyncStates, t]);

  const openSystemSettings = () => {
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

        // Auto-trigger dedup pipeline to get accurate group count (not raw conflict flags)
        if (conflictCount(summary.conflicts) > 0) {
          setDetectingDuplicates(true);
          try {
            const dedupResult = await window.kg.duplicate.findAll({
              entityType: 'Contact',
            });
            if (dedupResult.success && dedupResult.data) {
              setDuplicateGroupCount(dedupResult.data.total_groups ?? 0);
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

  // AC6: Hide entirely on non-macOS
  if (!status && !error) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-muted rounded w-1/4 mb-4"></div>
          <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
          <div className="h-4 bg-muted rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  if (status && !status.available) {
    return null; // AC6: hidden on non-macOS
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-foreground">
          {t('settings.integrations.macContacts.title')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('settings.integrations.macContacts.description')}
        </p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="bg-error-50 border border-error-300 rounded-lg p-4">
          <p className="text-error-700">{error}</p>
          <button
            onClick={() => setError(null)}
            className="mt-2 text-sm text-error-600 hover:text-error-700"
            aria-label={t('common.dismiss')}
          >
            {t('common.dismiss')}
          </button>
        </div>
      )}

      {/* Permission: Not Determined (AC2) */}
      {status?.permission === 'notDetermined' && (
        <div className="bg-info-50 border border-info-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-info-700 mb-2">
            {t('settings.integrations.macContacts.permissionRequired')}
          </h3>
          <p className="text-info-700 mb-4">
            {t('settings.integrations.macContacts.permissionExplainer')}
          </p>
          <button
            onClick={requestPermission}
            className="px-4 py-2 bg-info-600 text-white rounded-lg hover:bg-info-700 transition-colors"
          >
            {t('settings.integrations.macContacts.requestPermission')}
          </button>
        </div>
      )}

      {/* Permission: Denied (AC5) */}
      {status?.permission === 'denied' && (
        <div className="bg-warning-50 border border-warning-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-warning-800 mb-2">
            {t('settings.integrations.macContacts.permissionDenied')}
          </h3>
          <p className="text-warning-600 mb-4">
            {t(
              'settings.integrations.macContacts.permissionDeniedInstructions'
            )}
          </p>
          <button
            onClick={openSystemSettings}
            className="px-4 py-2 bg-warning-600 text-white rounded-lg hover:bg-warning-800 transition-colors"
          >
            {t('settings.integrations.macContacts.openSystemSettings')}
          </button>
        </div>
      )}

      {/* Import Action (AC1, AC3) — only show for first import */}
      {status?.permission === 'authorized' &&
        syncStates.length === 0 &&
        !importSummary && (
          <div className="bg-card border border-border rounded-lg p-6">
            <h3 className="text-lg font-medium text-foreground mb-4">
              {t('settings.integrations.macContacts.importSection')}
            </h3>

            <button
              onClick={startImport}
              disabled={importing || showConfirmation}
              className="w-full px-4 py-2 bg-success-600 text-white rounded-lg hover:bg-success-700 disabled:bg-muted-foreground/50 disabled:cursor-not-allowed transition-colors"
            >
              {importing
                ? t('settings.integrations.macContacts.importing')
                : t('settings.integrations.macContacts.importButton')}
            </button>

            {showConfirmation && !importing && (
              <div className="mt-4 bg-info-50 border border-info-200 rounded-lg p-4">
                <h4 className="text-sm font-medium text-info-800 mb-2">
                  {t('settings.integrations.macContacts.confirmImport.title')}
                </h4>
                <p className="text-sm text-info-700 mb-1">
                  {previewCount != null
                    ? t(
                        'settings.integrations.macContacts.confirmImport.descriptionWithCount',
                        { count: previewCount }
                      )
                    : t(
                        'settings.integrations.macContacts.confirmImport.description'
                      )}
                </p>
                <ul className="text-xs text-info-600 mb-3 list-disc list-inside space-y-0.5">
                  <li>
                    {t(
                      'settings.integrations.macContacts.confirmImport.bulletCreate'
                    )}
                  </li>
                  <li>
                    {t(
                      'settings.integrations.macContacts.confirmImport.bulletUpdate'
                    )}
                  </li>
                  <li>
                    {t(
                      'settings.integrations.macContacts.confirmImport.bulletPrivacy'
                    )}
                  </li>
                </ul>
                {status?.sampleNames && status.sampleNames.length > 0 && (
                  <details className="mb-3 text-xs">
                    <summary className="cursor-pointer text-info-700 hover:text-info-800 font-medium select-none">
                      {t(
                        'settings.integrations.macContacts.confirmImport.showSamples'
                      )}
                    </summary>
                    <ul className="mt-1.5 space-y-1 pl-1">
                      {status.sampleNames.map((name) => (
                        <li
                          key={name}
                          className="flex items-center gap-2 text-info-600"
                        >
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-info-200 text-info-800 text-[10px] font-medium shrink-0">
                            {name
                              .split(' ')
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </span>
                          {name}
                        </li>
                      ))}
                      {previewCount != null && previewCount > 3 && (
                        <li className="text-info-500 pl-7">
                          {t(
                            'settings.integrations.macContacts.confirmImport.andMore',
                            { count: previewCount - 3 }
                          )}
                        </li>
                      )}
                    </ul>
                  </details>
                )}
                <div className="flex gap-2">
                  <button
                    onClick={importContacts}
                    className="flex-1 px-3 py-2 text-sm bg-success-600 text-white rounded-lg hover:bg-success-700 transition-colors"
                  >
                    {t(
                      'settings.integrations.macContacts.confirmImport.confirm'
                    )}
                  </button>
                  <button
                    onClick={cancelImport}
                    className="flex-1 px-3 py-2 text-sm bg-card text-foreground border border-border rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}

            {importing && (
              <div className="mt-4">
                <div
                  role="progressbar"
                  aria-label={t(
                    'settings.integrations.macContacts.importingProgress'
                  )}
                  className="w-full bg-muted rounded-full h-2"
                >
                  <div className="bg-success-600 h-2 rounded-full animate-pulse w-2/3"></div>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t('settings.integrations.macContacts.importingProgress')}
                </p>
              </div>
            )}
          </div>
        )}

      {/* Import Summary — 3-bucket display (Story 9-5, AC6) */}
      {importSummary && (
        <div className="bg-success-50 border border-success-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-success-800 mb-3">
            {t('settings.integrations.macContacts.importComplete')}
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <div className="text-center p-3 bg-card rounded-lg">
              <p className="text-2xl font-bold text-success-700">
                {importSummary.created}
              </p>
              <p className="text-xs text-success-600">
                {t('settings.integrations.macContacts.created')}
              </p>
            </div>
            <div className="text-center p-3 bg-card rounded-lg">
              <p className="text-2xl font-bold text-info-700">
                {importSummary.updated}
              </p>
              <p className="text-xs text-info-600">
                {t('settings.integrations.macContacts.matched')}
              </p>
            </div>
            <div className="text-center p-3 bg-card rounded-lg">
              <p className="text-2xl font-bold text-warning-600">
                {detectingDuplicates
                  ? '…'
                  : (duplicateGroupCount ??
                    conflictCount(importSummary.conflicts))}
              </p>
              <p className="text-xs text-warning-600">
                {detectingDuplicates
                  ? t('settings.integrations.macContacts.detectingDuplicates')
                  : duplicateGroupCount !== null
                    ? t('settings.integrations.macContacts.duplicateGroups')
                    : t('settings.integrations.macContacts.needsReview')}
              </p>
            </div>
          </div>
          {/* Error bucket — only if errors > 0 */}
          {errorCount(importSummary.errors) > 0 && (
            <div className="text-center p-3 bg-card rounded-lg mt-3">
              <p className="text-2xl font-bold text-error-700">
                {errorCount(importSummary.errors)}
              </p>
              <p className="text-xs text-error-600">
                {t('settings.integrations.macContacts.errors')}
              </p>
            </div>
          )}
          {/* Review Duplicates link */}
          {(duplicateGroupCount ?? conflictCount(importSummary.conflicts)) >
            0 &&
            !detectingDuplicates && (
              <p className="mt-3 text-sm text-warning-600">
                <a
                  href="#duplicates"
                  className="underline hover:text-warning-700"
                  data-testid="review-duplicates-link"
                >
                  {t('settings.integrations.macContacts.reviewDuplicates')}
                </a>
              </p>
            )}
        </div>
      )}

      {/* Full Sync button (Story 9-7, AC1, AC3, AC7, AC8) — visible only post-import */}
      {status?.permission === 'authorized' && syncStates.length > 0 && (
        <div className="bg-card border border-border rounded-lg p-6">
          <h3 className="text-sm font-medium text-foreground">
            {t('settings.integrations.macContacts.fullSyncLabel')}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 mb-3">
            {t('settings.integrations.macContacts.fullSyncDescription')}
          </p>
          <button
            data-testid="sync-all-button"
            aria-label={t('settings.integrations.macContacts.reImportNow')}
            onClick={syncAll}
            disabled={syncingAll || importing}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {syncingAll
              ? t('settings.integrations.macContacts.importing')
              : t('settings.integrations.macContacts.reImportNow')}
          </button>
        </div>
      )}

      {/* Auto-sync Toggle (Story 9-5, AC7) */}
      {status?.permission === 'authorized' && (
        <div className="bg-card border border-border rounded-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-medium text-foreground">
                {t('settings.integrations.macContacts.autoSyncLabel')}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('settings.integrations.macContacts.autoSyncDescription')}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={autoSyncEnabled}
              onClick={handleAutoSyncToggle}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                autoSyncEnabled ? 'bg-success-600' : 'bg-muted'
              }`}
              data-testid="auto-sync-toggle"
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  autoSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      )}

      {/* Write-Back Settings (Story 9.3 - AC1, AC6) */}
      {status?.permission === 'authorized' && (
        <WriteBackSettings
          writeBackEnabled={writeBackEnabled}
          conflictPolicy={conflictPolicy}
          queueStats={queueStats}
          processingQueue={processingQueue}
          onToggle={handleWriteBackToggle}
          onPolicyChange={handlePolicyChange}
          onProcessQueue={processQueue}
          onRetryFailed={retryFailed}
          t={t}
        />
      )}

      {/* Connection Status (collapsible) */}
      {status?.permission === 'authorized' && (
        <details className="bg-card border border-border rounded-lg">
          <summary className="p-6 cursor-pointer select-none">
            <h3 className="text-lg font-medium text-foreground inline">
              {t('settings.integrations.macContacts.connectionStatus')}
            </h3>
          </summary>
          <div className="px-6 pb-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                {t('common.status')}
              </span>
              <span className="px-3 py-1 rounded-full text-sm font-medium bg-success-100 text-success-800">
                {t('settings.integrations.macContacts.connected')}
              </span>
            </div>
            {status.lastSync && (
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">
                  {t('settings.integrations.macContacts.lastSync')}
                </span>
                <span className="text-sm text-foreground">
                  {new Date(status.lastSync).toLocaleString()}
                </span>
              </div>
            )}
          </div>
        </details>
      )}

      {/* Sync States (collapsible) */}
      {syncStates.length > 0 && (
        <details className="bg-card border border-border rounded-lg">
          <summary className="p-6 cursor-pointer select-none">
            <h3 className="text-lg font-medium text-foreground inline">
              {t('settings.integrations.macContacts.recentSyncs', {
                count: syncStates.length,
              })}
            </h3>
          </summary>
          <div className="px-6 pb-6 space-y-2 max-h-96 overflow-y-auto">
            {syncStates.slice(0, 20).map((state) => (
              <div
                key={state.id}
                className="flex items-center justify-between p-3 bg-muted/50 rounded-lg"
              >
                <div className="flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {state.contactName || state.appleIdentifier}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(state.lastSynced).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`px-2 py-1 text-xs font-medium rounded-full ${
                    state.syncStatus === 'synced'
                      ? 'bg-success-100 text-success-800'
                      : state.syncStatus === 'conflict'
                        ? 'bg-warning-100 text-warning-800'
                        : state.syncStatus === 'error'
                          ? 'bg-error-100 text-error-700'
                          : 'bg-muted text-foreground'
                  }`}
                >
                  {t(
                    `settings.integrations.macContacts.syncStatus.${state.syncStatus}`
                  )}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};
