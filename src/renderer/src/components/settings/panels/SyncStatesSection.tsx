// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncStatesSection — Collapsible sync history display
 * Extracted from AppleContactsSyncPanel
 */

import React from 'react';
import type { SyncState } from './hooks/useAppleSync';

type TranslateFunction = (
  key: string,
  opts?: Record<string, unknown>
) => string;

export interface SyncStatesSectionProps {
  syncStates: SyncState[];
  t: TranslateFunction;
}

const STATUS_CLASS_MAP: Record<string, string> = {
  synced: 'bg-success-100 text-success-800',
  conflict: 'bg-warning-100 text-warning-800',
  error: 'bg-error-100 text-error-700',
};

const DEFAULT_STATUS_CLASS = 'bg-muted text-foreground';

export const SyncStatesSection: React.FC<SyncStatesSectionProps> = ({
  syncStates,
  t,
}) => {
  if (syncStates.length === 0) {
    return null;
  }

  return (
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
                STATUS_CLASS_MAP[state.syncStatus] || DEFAULT_STATUS_CLASS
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
  );
};
