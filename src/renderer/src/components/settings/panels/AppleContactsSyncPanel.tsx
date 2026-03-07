// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync Panel
 * UI for managing Apple Contacts synchronization
 * Story 9-1: Enhanced import with progress, summary, and permission recovery
 */

import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { useTranslation } from '../../../hooks';

interface SyncStatus {
  connected: boolean;
  available: boolean;
  permission?: 'notDetermined' | 'restricted' | 'denied' | 'authorized';
  canRequest?: boolean;
  lastSync?: string;
  reason?: string;
}

interface ImportSummary {
  total_processed: number;
  created: number;
  updated: number;
  conflicts: number | any[];
  errors: number | string[];
  processing_time_ms?: number;
}

interface SyncState {
  id: string;
  contact_id?: string;
  apple_identifier: string;
  last_synced: string;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  sync_direction: 'to_apple' | 'from_apple' | 'bidirectional';
  metadata: any;
}

export const AppleContactsSyncPanel: React.FC = () => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [importing, setImporting] = useState(false);
  const [syncStates, setSyncStates] = useState<SyncState[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(
    null
  );

  const loadStatus = useCallback(async () => {
    try {
      const result = await window.kg.invoke('macContacts:getStatus');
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
      const result = await window.kg.invoke('macContacts:getSyncStates');
      if (result.success) {
        setSyncStates(result.data || []);
      }
    } catch (err) {
      logger.error('Failed to load sync states:', { error: err });
    }
  };

  useEffect(() => {
    loadStatus();
    loadSyncStates();
  }, [loadStatus]);

  const requestPermission = async () => {
    try {
      const result = await window.kg.invoke('macContacts:requestPermission');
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

  const importContacts = async () => {
    setImporting(true);
    setError(null);
    setImportSummary(null);

    try {
      const result = await window.kg.invoke('macContacts:import', {
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      if (result.success && result.data) {
        setImportSummary(result.data);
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

  const conflictCount = (c: number | any[]) =>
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
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800">{error}</p>
          <button
            onClick={() => setError(null)}
            className="mt-2 text-sm text-red-600 hover:text-red-800"
            aria-label={t('common.dismiss')}
          >
            {t('common.dismiss')}
          </button>
        </div>
      )}

      {/* Permission: Not Determined (AC2) */}
      {status?.permission === 'notDetermined' && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-blue-900 mb-2">
            {t('settings.integrations.macContacts.permissionRequired')}
          </h3>
          <p className="text-blue-700 mb-4">
            {t('settings.integrations.macContacts.permissionExplainer')}
          </p>
          <button
            onClick={requestPermission}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {t('settings.integrations.macContacts.requestPermission')}
          </button>
        </div>
      )}

      {/* Permission: Denied (AC5) */}
      {status?.permission === 'denied' && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-yellow-900 mb-2">
            {t('settings.integrations.macContacts.permissionDenied')}
          </h3>
          <p className="text-yellow-700 mb-4">
            {t(
              'settings.integrations.macContacts.permissionDeniedInstructions'
            )}
          </p>
          <button
            onClick={openSystemSettings}
            className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors"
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
            onClick={importContacts}
            disabled={importing}
            className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
          >
            {importing
              ? t('settings.integrations.macContacts.importing')
              : t('settings.integrations.macContacts.importButton')}
          </button>

          {importing && (
            <div className="mt-4">
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div className="bg-green-600 h-2 rounded-full animate-pulse w-2/3"></div>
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
        <div className="bg-green-50 border border-green-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-green-900 mb-3">
            {t('settings.integrations.macContacts.importComplete')}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-green-700">
                {importSummary.created}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.created')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-blue-700">
                {importSummary.updated}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.updated')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-yellow-700">
                {conflictCount(importSummary.conflicts)}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.duplicatesFlagged')}
              </p>
            </div>
            <div className="text-center p-3 bg-white rounded-lg">
              <p className="text-2xl font-bold text-red-700">
                {errorCount(importSummary.errors)}
              </p>
              <p className="text-xs text-gray-500">
                {t('settings.integrations.macContacts.errors')}
              </p>
            </div>
          </div>
          {conflictCount(importSummary.conflicts) > 0 && (
            <button
              onClick={() => {
                /* Navigate to duplicates page - Epic 4 */
              }}
              className="mt-4 w-full px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 transition-colors"
            >
              {t('settings.integrations.macContacts.reviewDuplicates')}
            </button>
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
            <span className="px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-800">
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
                    {state.apple_identifier}
                  </p>
                  <p className="text-xs text-gray-500">
                    {new Date(state.last_synced).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`px-2 py-1 text-xs font-medium rounded-full ${
                    state.sync_status === 'synced'
                      ? 'bg-green-100 text-green-800'
                      : state.sync_status === 'conflict'
                        ? 'bg-yellow-100 text-yellow-800'
                        : state.sync_status === 'error'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {state.sync_status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
