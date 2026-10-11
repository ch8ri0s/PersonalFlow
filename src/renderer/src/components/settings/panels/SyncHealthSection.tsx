// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncHealthSection — sync-health readout (Story 53.6, AC4 — seed of UX-DR5;
 * quarantine readout + retry added Story 53.7 Task 5.4).
 * Extracted from AppleContactsSyncPanel to keep its render complexity down.
 */

import React from 'react';
import type { SyncHealth } from './hooks/useAppleSync';

type TranslateFunction = (
  key: string,
  opts?: Record<string, unknown>
) => string;

export interface SyncHealthSectionProps {
  syncHealth: SyncHealth;
  retryingQuarantined: boolean;
  onRetryQuarantined: () => void;
  t: TranslateFunction;
}

export const SyncHealthSection: React.FC<SyncHealthSectionProps> = ({
  syncHealth,
  retryingQuarantined,
  onRetryQuarantined,
  t,
}) => {
  return (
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
              : t('settings.integrations.macContacts.syncHealth.lastSyncNever')}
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
              : t('settings.integrations.macContacts.syncHealth.noConflicts')}
          </dd>
        </div>
        {/* Quarantine readout (Story 53.7 Task 5.4) — always a text label,
            never color-only, matching the token-state row above. */}
        <div className="flex items-center justify-between">
          <dt>
            {t('settings.integrations.macContacts.syncHealth.quarantinedTitle')}
          </dt>
          <dd className="flex items-center gap-2">
            {syncHealth.quarantinedCount > 0
              ? t(
                  'settings.integrations.macContacts.syncHealth.quarantinedCount',
                  { count: syncHealth.quarantinedCount }
                )
              : t('settings.integrations.macContacts.syncHealth.noQuarantined')}
            {syncHealth.quarantinedCount > 0 && (
              <button
                type="button"
                data-testid="retry-quarantined-button"
                onClick={onRetryQuarantined}
                disabled={retryingQuarantined}
                className="px-2 py-1 text-xs bg-card text-foreground border border-border rounded-md hover:bg-muted/50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {retryingQuarantined
                  ? t(
                      'settings.integrations.macContacts.syncHealth.retryingQuarantined'
                    )
                  : t(
                      'settings.integrations.macContacts.syncHealth.retryQuarantined'
                    )}
              </button>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
};
