// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Sync Panel
 * UI for managing Apple Contacts synchronization
 * Story 9-1: Enhanced import with progress, summary, and permission recovery
 *
 * Sub-components: ImportSummaryDisplay, SyncStatesSection, WriteBackSettings
 * State/handlers: useAppleSync hook
 */

import React from 'react';
import { useTranslation } from '../../../hooks';
import { useAppleSync } from './hooks/useAppleSync';
import { ImportSummaryDisplay } from './ImportSummaryDisplay';
import { SyncStatesSection } from './SyncStatesSection';
import { WriteBackSettings } from './WriteBackSettings';

export const AppleContactsSyncPanel: React.FC = () => {
  const { t } = useTranslation();
  const {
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
    syncIntervalMinutes,
    syncingAll,
    syncHealth,
    setError,
    requestPermission,
    openSystemSettings,
    startImport,
    cancelImport,
    importContacts,
    syncAll,
    handleAutoSyncToggle,
    handleSyncIntervalChange,
    handleWriteBackToggle,
    handlePolicyChange,
    processQueue,
    retryFailed,
  } = useAppleSync(t);

  // AC6: Loading skeleton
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

  // AC6: Hide entirely on non-macOS
  if (status && !status.available) {
    return null;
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

      {/* Import Action (AC1, AC3) -- only show for first import */}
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

      {/* Import Summary -- 3-bucket display (Story 9-5, AC6) */}
      {importSummary && (
        <ImportSummaryDisplay
          importSummary={importSummary}
          duplicateGroupCount={duplicateGroupCount}
          detectingDuplicates={detectingDuplicates}
          t={t}
        />
      )}

      {/* Full Sync button (Story 9-7, AC1, AC3, AC7, AC8) -- visible only post-import */}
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

          {autoSyncEnabled && (
            <div className="mt-4 flex items-center gap-2">
              <label
                htmlFor="syncIntervalMinutes"
                className="text-xs text-muted-foreground"
              >
                {t('settings.integrations.macContacts.autoSyncIntervalLabel')}
              </label>
              <select
                id="syncIntervalMinutes"
                data-testid="sync-interval-select"
                value={syncIntervalMinutes}
                onChange={(e) =>
                  handleSyncIntervalChange(Number(e.target.value))
                }
                className="px-2 py-1 border border-border rounded-lg text-xs bg-background"
              >
                {[5, 15, 30, 60, 120].map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes}{' '}
                    {t('settings.integrations.macContacts.autoSyncIntervalUnit')}
                  </option>
                ))}
              </select>
            </div>
          )}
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

      {/* Sync-health readout (Story 53.6, AC4 — seed of UX-DR5) */}
      {status?.permission === 'authorized' && syncHealth && (
        <section
          aria-label={t('settings.integrations.macContacts.syncHealth.title')}
          className="bg-card border border-border rounded-lg p-6"
        >
          <h3 className="text-sm font-medium text-foreground mb-3">
            {t('settings.integrations.macContacts.syncHealth.title')}
          </h3>
          <dl className="space-y-1.5 text-sm text-muted-foreground">
            <div className="flex items-center justify-between">
              <dt>{t('settings.integrations.macContacts.lastSync')}</dt>
              <dd>
                {syncHealth.lastSync
                  ? t('settings.integrations.macContacts.syncHealth.lastSync', {
                      time: new Date(syncHealth.lastSync).toLocaleString(),
                    })
                  : t(
                      'settings.integrations.macContacts.syncHealth.lastSyncNever'
                    )}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>{t('settings.integrations.macContacts.connectionStatus')}</dt>
              {/* Non-color-only status (UX-DR6): the token state is always a
                  text label, never conveyed by color alone. */}
              <dd>
                {syncHealth.tokenState === 'present'
                  ? t(
                      'settings.integrations.macContacts.syncHealth.tokenStatePresent'
                    )
                  : t(
                      'settings.integrations.macContacts.syncHealth.tokenStateResyncPending'
                    )}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>{t('settings.integrations.macContacts.conflict.title')}</dt>
              <dd>
                {syncHealth.pendingConflicts > 0
                  ? t(
                      'settings.integrations.macContacts.syncHealth.pendingConflicts',
                      { count: syncHealth.pendingConflicts }
                    )
                  : t(
                      'settings.integrations.macContacts.syncHealth.noConflicts'
                    )}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* Sync States (collapsible) */}
      <SyncStatesSection syncStates={syncStates} t={t} />
    </div>
  );
};
