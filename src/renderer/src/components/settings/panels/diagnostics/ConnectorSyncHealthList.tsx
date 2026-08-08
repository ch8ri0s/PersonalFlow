// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectorSyncHealthList — per-connector sync-health readout for the
 * Diagnostics panel (Story 57.2, AC6).
 *
 * Defensive by construction: Apple Contacts is the ONLY connector with a
 * real sync-health surface today (`macContacts:getSyncHealth`, Story 53.6).
 * Every other known connector renders an explicit "sync health not
 * available" row, so 53.6/54.x can populate more rows later without
 * touching this component.
 *
 * Read-only: no writes, no sync triggers. One row failing (handler missing,
 * IPC throw, connector never configured) never affects another row — the
 * Apple fetch is isolated in its own state and every row is rendered from a
 * static registry keyed by a stable connector id.
 */

import React, { FC, useCallback, useEffect, useRef, useState } from 'react';
import { appleSyncClient } from '../../../../ipc/clients';
import type { AppleSyncHealth } from '../../../../ipc/operations/appleSyncOperations';
import { useTranslation } from '../../../../hooks';
import { logger } from '../../../../utils/logger';

/** Connectors the panel knows about, in display order. Stable ids double as React keys. */
const KNOWN_CONNECTORS = [
  { id: 'appleContacts', labelKey: 'diagnostics.connectors.appleContacts' },
  { id: 'gmail', labelKey: 'diagnostics.connectors.gmail' },
  { id: 'linkedin', labelKey: 'diagnostics.connectors.linkedin' },
  { id: 'calendar', labelKey: 'diagnostics.connectors.calendar' },
] as const;

type TranslateFn = (key: string, params?: Record<string, unknown>) => string;

interface RowProps {
  label: string;
  children: React.ReactNode;
  testId: string;
}

const ConnectorRow: FC<RowProps> = ({ label, children, testId }) => (
  <div
    className="rounded-lg border border-border bg-card p-3"
    data-testid={testId}
  >
    <h4 className="text-sm font-medium text-foreground mb-2">{label}</h4>
    {children}
  </div>
);

interface AppleRowProps {
  health: AppleSyncHealth | null;
  failed: boolean;
  loading: boolean;
  t: TranslateFn;
}

/**
 * Apple Contacts row — mirrors SyncHealthSection's `<dl>` readout shape so
 * both surfaces read identically. Every status is a text label, never a
 * color alone (UX-DR6).
 */
const AppleSyncHealthRow: FC<AppleRowProps> = ({
  health,
  failed,
  loading,
  t,
}) => {
  if (loading) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('diagnostics.loading')}
      </p>
    );
  }
  if (failed || !health) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="connector-sync-health-appleContacts-unavailable"
      >
        {t('diagnostics.syncHealth.notAvailable')}
      </p>
    );
  }

  return (
    <dl
      className="space-y-1.5 text-sm text-muted-foreground"
      data-testid="connector-sync-health-appleContacts-readout"
    >
      <div className="flex items-center justify-between gap-4">
        <dt>{t('diagnostics.syncHealth.lastSync')}</dt>
        <dd>
          {health.lastSync
            ? new Date(health.lastSync).toLocaleString()
            : t('diagnostics.syncHealth.lastSyncNever')}
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4">
        <dt>{t('diagnostics.syncHealth.tokenState')}</dt>
        <dd>
          {health.tokenState === 'present'
            ? t('diagnostics.syncHealth.tokenStatePresent')
            : t('diagnostics.syncHealth.tokenStateResyncPending')}
        </dd>
      </div>
      <div className="flex items-center justify-between gap-4">
        <dt>{t('diagnostics.syncHealth.pendingConflicts')}</dt>
        <dd>{health.pendingConflicts}</dd>
      </div>
      <div className="flex items-center justify-between gap-4">
        <dt>{t('diagnostics.syncHealth.quarantined')}</dt>
        <dd>{health.quarantinedCount}</dd>
      </div>
    </dl>
  );
};

export interface ConnectorSyncHealthListProps {
  'data-testid'?: string;
}

export const ConnectorSyncHealthList: FC<ConnectorSyncHealthListProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings } = useTranslation();
  const [appleHealth, setAppleHealth] = useState<AppleSyncHealth | null>(null);
  const [appleFailed, setAppleFailed] = useState(false);
  const [appleLoading, setAppleLoading] = useState(true);
  const mountedRef = useRef(true);

  const loadAppleHealth = useCallback(async () => {
    try {
      const result = await appleSyncClient.getSyncHealth();
      if (!mountedRef.current) return;
      if (result.success && result.data) {
        setAppleHealth(result.data);
        setAppleFailed(false);
      } else {
        // Not configured / handler absent — an honest "not available", not an error banner.
        setAppleFailed(true);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setAppleFailed(true);
      logger.debug('Apple sync health unavailable for diagnostics panel:', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      if (mountedRef.current) setAppleLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadAppleHealth();
    return () => {
      mountedRef.current = false;
    };
  }, [loadAppleHealth]);

  return (
    <section
      aria-label={tSettings('diagnostics.syncHealth.title')}
      className="space-y-2"
      data-testid={dataTestId || 'diagnostics-connector-sync-health'}
    >
      <h3 className="text-sm font-medium text-foreground">
        {tSettings('diagnostics.syncHealth.title')}
      </h3>
      <p className="text-xs text-muted-foreground">
        {tSettings('diagnostics.syncHealth.description')}
      </p>
      <div className="space-y-2">
        {KNOWN_CONNECTORS.map(({ id, labelKey }) => (
          <ConnectorRow
            key={id}
            label={tSettings(labelKey)}
            testId={`connector-sync-health-${id}`}
          >
            {id === 'appleContacts' ? (
              <AppleSyncHealthRow
                health={appleHealth}
                failed={appleFailed}
                loading={appleLoading}
                t={tSettings}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                {tSettings('diagnostics.syncHealth.notAvailable')}
              </p>
            )}
          </ConnectorRow>
        ))}
      </div>
    </section>
  );
};

export default ConnectorSyncHealthList;
