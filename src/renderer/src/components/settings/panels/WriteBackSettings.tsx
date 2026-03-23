// SPDX-License-Identifier: EUPL-1.2
/**
 * Write-Back Settings sub-component for Apple Contacts Sync Panel
 * Extracted to keep AppleContactsSyncPanel under max-lines limit
 */
import React from 'react';

interface WriteBackQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

type ConflictPolicy = 'prefer_personalflow' | 'prefer_apple' | 'always_ask';

export interface WriteBackSettingsProps {
  writeBackEnabled: boolean;
  conflictPolicy: ConflictPolicy;
  queueStats: WriteBackQueueStats | null;
  processingQueue: boolean;
  onToggle: () => void;
  onPolicyChange: (policy: ConflictPolicy) => void;
  onProcessQueue: () => void;
  onRetryFailed: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}

export const WriteBackSettings: React.FC<WriteBackSettingsProps> = ({
  writeBackEnabled,
  conflictPolicy,
  queueStats,
  processingQueue,
  onToggle,
  onPolicyChange,
  onProcessQueue,
  onRetryFailed,
  t,
}) => (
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
          {t('settings.integrations.macContacts.writeBack.enableDescription')}
        </p>
      </div>
      <button
        id="writeBackToggle"
        role="switch"
        aria-checked={writeBackEnabled}
        onClick={onToggle}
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
            onChange={(e) => onPolicyChange(e.target.value as ConflictPolicy)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="always_ask">
              {t('settings.integrations.macContacts.writeBack.policyAlwaysAsk')}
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
              {t('settings.integrations.macContacts.writeBack.queueStatus')}
            </p>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div>
                <p className="text-lg font-bold text-info-600">
                  {queueStats.pending}
                </p>
                <p className="text-xs text-gray-500">
                  {t('settings.integrations.macContacts.writeBack.pending')}
                </p>
              </div>
              <div>
                <p className="text-lg font-bold text-success-600">
                  {queueStats.completed}
                </p>
                <p className="text-xs text-gray-500">
                  {t('settings.integrations.macContacts.writeBack.completed')}
                </p>
              </div>
              <div>
                <p className="text-lg font-bold text-error-600">
                  {queueStats.failed}
                </p>
                <p className="text-xs text-gray-500">
                  {t('settings.integrations.macContacts.writeBack.failed')}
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
            onClick={onProcessQueue}
            disabled={processingQueue}
            className="flex-1 px-3 py-2 text-sm bg-info-600 text-white rounded-lg hover:bg-info-700 disabled:bg-gray-400 transition-colors"
          >
            {processingQueue
              ? t('settings.integrations.macContacts.writeBack.processing')
              : t('settings.integrations.macContacts.writeBack.processNow')}
          </button>
          {queueStats && queueStats.failed > 0 && (
            <button
              onClick={onRetryFailed}
              className="flex-1 px-3 py-2 text-sm bg-warning-600 text-white rounded-lg hover:bg-warning-700 transition-colors"
            >
              {t('settings.integrations.macContacts.writeBack.retryFailed')}
            </button>
          )}
        </div>
      </>
    )}
  </div>
);
