// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync Panel
 * UI for managing Apple Contacts synchronization
 * Story 9-1: Enhanced import with progress, summary, and permission recovery
 */

import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { useTranslation } from '../../../hooks';
import { useToast } from '../../../hooks/app/useToast';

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

  // Write-back state (Story 9.3)
  const [writeBackEnabled, setWriteBackEnabled] = useState(false);
  const [conflictPolicy, setConflictPolicy] =
    useState<ConflictPolicy>('always_ask');
  const [queueStats, setQueueStats] = useState<WriteBackQueueStats | null>(
    null
  );
  const [processingQueue, setProcessingQueue] = useState(false);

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

  const loadSyncStates = async () => {
    try {
      const result = await window.kg.invoke('macContacts:getSyncStates', {});
      if (result.success) {
        const states = (result.data || []).map(
          (s: Record<string, unknown>) => ({
            id: s.id,
            contactId: s.contact_id ?? s.contactId,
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
  };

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
  }, [loadStatus, loadWriteBackStatus, loadWriteBackSettings]);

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
        setImportSummary({
          totalProcessed: d.total_processed ?? d.totalProcessed,
          created: d.created,
          updated: d.updated,
          conflicts: d.conflicts,
          errors: d.errors,
          processingTimeMs: d.processing_time_ms ?? d.processingTimeMs,
        });
        await loadSyncStates();
        await loadStatus();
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

  const conflictCount = (c: number | unknown[]) =>
    typeof c === 'number' ? c : Array.isArray(c) ? c.length : 0;
  const errorCount = (e: number | string[]) =>
    typeof e === 'number' ? e : Array.isArray(e) ? e.length : 0;

  // AC6: Hide entirely on non-macOS
  if (!status && !error) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2"></div>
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
        <h2 className="text-2xl font-bold text-gray-900">
          {t('settings.integrations.macContacts.title')}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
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

      {/* Import Action (AC1, AC3) */}
      {status?.permission === 'authorized' && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {t('settings.integrations.macContacts.importSection')}
          </h3>

          <button
            onClick={startImport}
            disabled={importing || showConfirmation}
            className="w-full px-4 py-2 bg-success-600 text-white rounded-lg hover:bg-success-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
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
                  {t('settings.integrations.macContacts.confirmImport.confirm')}
                </button>
                <button
                  onClick={cancelImport}
                  className="flex-1 px-3 py-2 text-sm bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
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
                className="w-full bg-gray-200 rounded-full h-2"
              >
                <div className="bg-success-600 h-2 rounded-full animate-pulse w-2/3"></div>
              </div>
              <p className="mt-2 text-sm text-gray-500">
                {t('settings.integrations.macContacts.importingProgress')}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Import Summary (AC4) */}
      {importSummary && (
        <div className="bg-success-50 border border-success-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-success-800 mb-3">
            {t('settings.integrations.macContacts.importComplete')}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-success-700">
                {importSummary.created}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.created')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-info-700">
                {importSummary.updated}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.updated')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-warning-600">
                {conflictCount(importSummary.conflicts)}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.duplicatesFlagged')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-error-700">
                {errorCount(importSummary.errors)}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.errors')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Write-Back Settings (Story 9.3 - AC1, AC6) */}
      {status?.permission === 'authorized' && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {t('settings.integrations.macContacts.writeBack.title')}
          </h3>

          {/* Write-Back Toggle */}
          <div className="flex items-center justify-between mb-4">
            <div>
              <label
                htmlFor="writeBackToggle"
                className="text-sm font-medium text-gray-700"
              >
                {t('settings.integrations.macContacts.writeBack.enableLabel')}
              </label>
              <p className="text-xs text-gray-500">
                {t(
                  'settings.integrations.macContacts.writeBack.enableDescription'
                )}
              </p>
            </div>
            <button
              id="writeBackToggle"
              role="switch"
              aria-checked={writeBackEnabled}
              onClick={handleWriteBackToggle}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                writeBackEnabled ? 'bg-success-600' : 'bg-gray-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  writeBackEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Conflict Resolution Policy */}
          {writeBackEnabled && (
            <>
              <div className="mb-4">
                <label
                  htmlFor="conflictPolicy"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  {t(
                    'settings.integrations.macContacts.writeBack.conflictPolicyLabel'
                  )}
                </label>
                <select
                  id="conflictPolicy"
                  value={conflictPolicy}
                  onChange={(e) =>
                    handlePolicyChange(e.target.value as ConflictPolicy)
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                >
                  <option value="always_ask">
                    {t(
                      'settings.integrations.macContacts.writeBack.policyAlwaysAsk'
                    )}
                  </option>
                  <option value="prefer_personalflow">
                    {t(
                      'settings.integrations.macContacts.writeBack.policyPreferLocal'
                    )}
                  </option>
                  <option value="prefer_apple">
                    {t(
                      'settings.integrations.macContacts.writeBack.policyPreferApple'
                    )}
                  </option>
                </select>
              </div>

              {/* Queue Status */}
              {queueStats && (
                <div className="mb-4 p-3 bg-gray-50 rounded-lg">
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    {t(
                      'settings.integrations.macContacts.writeBack.queueStatus'
                    )}
                  </p>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    <div>
                      <p className="text-lg font-bold text-info-600">
                        {queueStats.pending}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t(
                          'settings.integrations.macContacts.writeBack.pending'
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-success-600">
                        {queueStats.completed}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t(
                          'settings.integrations.macContacts.writeBack.completed'
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-error-600">
                        {queueStats.failed}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t(
                          'settings.integrations.macContacts.writeBack.failed'
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-gray-600">
                        {queueStats.total}
                      </p>
                      <p className="text-xs text-gray-500">
                        {t('settings.integrations.macContacts.writeBack.total')}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-2">
                <button
                  onClick={processQueue}
                  disabled={processingQueue}
                  className="flex-1 px-3 py-2 text-sm bg-info-600 text-white rounded-lg hover:bg-info-700 disabled:bg-gray-400 transition-colors"
                >
                  {processingQueue
                    ? t(
                        'settings.integrations.macContacts.writeBack.processing'
                      )
                    : t(
                        'settings.integrations.macContacts.writeBack.processNow'
                      )}
                </button>
                {queueStats && queueStats.failed > 0 && (
                  <button
                    onClick={retryFailed}
                    className="flex-1 px-3 py-2 text-sm bg-warning-600 text-white rounded-lg hover:bg-warning-700 transition-colors"
                  >
                    {t(
                      'settings.integrations.macContacts.writeBack.retryFailed'
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Connection Status */}
      {status?.permission === 'authorized' && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {t('settings.integrations.macContacts.connectionStatus')}
          </h3>
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-600">{t('common.status')}</span>
            <span className="px-3 py-1 rounded-full text-sm font-medium bg-success-100 text-success-800">
              {t('settings.integrations.macContacts.connected')}
            </span>
          </div>
          {status.lastSync && (
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm text-gray-600">
                {t('settings.integrations.macContacts.lastSync')}
              </span>
              <span className="text-sm text-gray-900">
                {new Date(status.lastSync).toLocaleString()}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Sync States */}
      {syncStates.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {t('settings.integrations.macContacts.recentSyncs', {
              count: syncStates.length,
            })}
          </h3>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {syncStates.slice(0, 20).map((state) => (
              <div
                key={state.id}
                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
              >
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-900">
                    {state.appleIdentifier}
                  </p>
                  <p className="text-xs text-gray-500">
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
                          : 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {t(
                    `settings.integrations.macContacts.syncStatus.${state.syncStatus}`
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
