// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync Panel
 * UI for managing Apple Contacts synchronization
 */

import React, { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { useTranslation } from '../../../hooks';

interface SyncStatus {
  connected: boolean;
  available: boolean;
  permission?: string;
  canRequest?: boolean;
  reason?: string;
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
  const { tSettings, tCommon } = useTranslation();
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStates, setSyncStates] = useState<SyncState[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadStatus();
    loadSyncStates();
  }, []);

  const loadStatus = async () => {
    try {
      const result = await window.kg.invoke('macContacts:getStatus');

      if (result.success) {
        setStatus(result.data);
      } else {
        setError(result.error || 'Failed to load status');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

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

  const requestPermission = async () => {
    try {
      const result = await window.kg.invoke('macContacts:requestPermission');

      if (result.success) {
        await loadStatus();
      } else {
        setError(result.error || 'Permission request failed');
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const startSync = async () => {
    setSyncing(true);
    setError(null);

    try {
      const result = await window.kg.invoke('macContacts:sync', {
        direction: 'bidirectional',
        conflict_resolution: 'manual',
        auto_deduplicate: true,
      });

      if (result.success) {
        await loadSyncStates();
        alert(
          tSettings('syncComplete', {
            created: result.data.created,
            updated: result.data.updated,
            conflicts: result.data.conflicts,
          })
        );
      } else {
        setError(result.error || tSettings('syncFailed'));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const importContacts = async () => {
    setSyncing(true);
    setError(null);

    try {
      const result = await window.kg.invoke('macContacts:import', {
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      if (result.success) {
        await loadSyncStates();
        alert(tSettings('importSuccessful', { created: result.data.created }));
      } else {
        setError(result.error || tSettings('importFailed'));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const getSyncStatusBadge = (syncStatus: string) => {
    switch (syncStatus) {
      case 'synced':
        return (
          <span className="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800">
            {tSettings('synced')}
          </span>
        );
      case 'conflict':
        return (
          <span className="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800">
            {tSettings('conflict')}
          </span>
        );
      case 'error':
        return (
          <span className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800">
            {tCommon('error')}
          </span>
        );
      case 'pending':
        return (
          <span className="px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-800">
            {tSettings('pending')}
          </span>
        );
      default:
        return null;
    }
  };

  if (!status) {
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

  if (!status.available) {
    return (
      <div className="p-6">
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <h3 className="text-lg font-medium text-yellow-900 mb-2">
            {tSettings('appleContactsNotAvailable')}
          </h3>
          <p className="text-yellow-700">{status.reason}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-gray-900">
          {tSettings('appleContactsSync')}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {tSettings('syncWithMacOS')}
        </p>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800">{error}</p>
          <button
            onClick={() => setError(null)}
            className="mt-2 text-sm text-red-600 hover:text-red-800"
          >
            {tSettings('dismiss')}
          </button>
        </div>
      )}

      {/* Status Card */}
      <div className="bg-white border border-gray-200 rounded-lg p-6">
        <h3 className="text-lg font-medium text-gray-900 mb-4">
          {tSettings('connectionStatus')}
        </h3>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-600">{tSettings('status')}</span>
            <span
              className={`px-3 py-1 rounded-full text-sm font-medium ${
                status.connected
                  ? 'bg-green-100 text-green-800'
                  : 'bg-gray-100 text-gray-800'
              }`}
            >
              {status.connected
                ? tSettings('connected')
                : tSettings('notConnected')}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-600">
              {tSettings('permission')}
            </span>
            <span className="text-sm font-medium text-gray-900">
              {status.permission || tSettings('notDetermined')}
            </span>
          </div>

          {!status.connected && status.canRequest && (
            <button
              onClick={requestPermission}
              className="w-full mt-4 px-4 py-2 bg-blue-primary text-white rounded-lg hover:bg-blue-primary/90 transition-colors"
            >
              {tSettings('requestPermission')}
            </button>
          )}
        </div>
      </div>

      {/* Sync Actions */}
      {status.connected && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {tSettings('syncActions')}
          </h3>

          <div className="space-y-3">
            <button
              onClick={startSync}
              disabled={syncing}
              className="w-full px-4 py-2 bg-blue-primary text-white rounded-lg hover:bg-blue-primary/90 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {syncing ? tSettings('syncing') : tSettings('syncContacts')}
            </button>

            <button
              onClick={importContacts}
              disabled={syncing}
              className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {syncing ? tSettings('importing') : tSettings('importFromApple')}
            </button>
          </div>

          <p className="mt-4 text-xs text-gray-500">
            {tSettings('autoDetectDuplicates')}
          </p>
        </div>
      )}

      {/* Sync States */}
      {syncStates.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <h3 className="text-lg font-medium text-gray-900 mb-4">
            {tSettings('recentSyncs', { count: syncStates.length })}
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

                <div className="flex items-center gap-2">
                  {getSyncStatusBadge(state.sync_status)}
                  <span className="text-xs text-gray-500">
                    {state.sync_direction}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
