// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectorSyncHealthList — per-connector sync-health readout for the
 * Diagnostics panel (Story 57.2, AC6).
 *
 * A connector whose source is hidden (AD-31) gets no row and no read
 * (Story 89.2).
 *
 * Defensive by construction: Apple Contacts (`macContacts:getSyncHealth`,
 * Story 53.6) and Outlook (`outlook:getSyncHealth`, Story 54.3) have a real
 * sync-health surface. Every other known connector renders an explicit
 * "sync health not available" row.
 *
 * Read-only: no writes, no sync triggers. One row failing (handler missing,
 * IPC throw, connector never configured) never affects another row — the
 * Apple fetch is isolated in its own state and every row is rendered from a
 * static registry keyed by a stable connector id.
 */

import React, { FC, useCallback, useEffect, useRef, useState } from 'react';
import { appleSyncClient, outlookClient } from '../../../../ipc/clients';
import type { AppleSyncHealth } from '../../../../ipc/operations/appleSyncOperations';
import type { OutlookSyncHealth } from '../../../../ipc/operations/outlookOperations';
import { useTranslation } from '../../../../hooks';
import { logger } from '../../../../utils/logger';
import { useHiddenSources } from '../../../../hooks/app/useHiddenSources';

/**
 * Connectors the panel knows about, in display order. Stable ids double as
 * React keys. `source` is the plugin (AD-31 name): a hidden one gets no row
 * (Story 89.2).
 */
const KNOWN_CONNECTORS = [
  {
    id: 'appleContacts',
    source: 'apple-contacts',
    labelKey: 'diagnostics.connectors.appleContacts',
  },
  {
    id: 'outlook',
    source: 'outlook',
    labelKey: 'diagnostics.connectors.outlook',
  },
  { id: 'gmail', source: 'gmail', labelKey: 'diagnostics.connectors.gmail' },
  {
    id: 'linkedin',
    source: 'linkedin',
    labelKey: 'diagnostics.connectors.linkedin',
  },
  {
    id: 'calendar',
    source: 'calendar',
    labelKey: 'diagnostics.connectors.calendar',
  },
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

/** Resync reason → its label; any other value reads "reason unknown". */
const RESYNC_REASON_KEYS: Record<string, string> = {
  'token-expired': 'diagnostics.syncHealth.resyncTokenExpired',
  'folder-removed': 'diagnostics.syncHealth.resyncFolderRemoved',
};

/**
 * Outlook row (Story 54.3) — same `<dl>` shape and text-only states as the
 * Apple row. Fetches its own readout so a failure stays in this row.
 */
const OutlookSyncHealthRow: FC<{ t: TranslateFn }> = ({ t }) => {
  const [health, setHealth] = useState<OutlookSyncHealth | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    outlookClient
      .getSyncHealth()
      .then((result) => {
        if (mounted) setHealth(result.success ? (result.data ?? null) : null);
      })
      .catch((err: unknown) => {
        logger.debug('Outlook sync health unavailable for diagnostics panel:', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('diagnostics.loading')}
      </p>
    );
  }
  if (!health) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="connector-sync-health-outlook-unavailable"
      >
        {t('diagnostics.syncHealth.notAvailable')}
      </p>
    );
  }
  const rows = [
    {
      id: 'lastSync',
      label: t('diagnostics.syncHealth.lastSync'),
      value: health.lastCompletedAt
        ? new Date(health.lastCompletedAt).toLocaleString()
        : t('diagnostics.syncHealth.lastSyncNever'),
    },
    {
      id: 'tokenState',
      label: t('diagnostics.syncHealth.tokenState'),
      value: health.hasCursor
        ? t('diagnostics.syncHealth.tokenStatePresent')
        : t('diagnostics.syncHealth.tokenStateResyncPending'),
    },
    {
      id: 'folders',
      label: t('diagnostics.syncHealth.folders'),
      value: String(health.foldersWithDeltaLink),
    },
    {
      id: 'conflicts',
      label: t('diagnostics.syncHealth.pendingConflicts'),
      value: String(health.openConflicts),
    },
    {
      id: 'quarantined',
      label: t('diagnostics.syncHealth.quarantined'),
      value: String(health.quarantined),
    },
    {
      id: 'photos',
      label: t('diagnostics.syncHealth.photosPending'),
      value: String(health.photosPending),
    },
    {
      id: 'lastResync',
      label: t('diagnostics.syncHealth.lastResync'),
      value: health.lastResyncAt
        ? `${new Date(health.lastResyncAt).toLocaleString()} (${t(
            RESYNC_REASON_KEYS[health.lastResyncReason ?? ''] ??
              'diagnostics.syncHealth.resyncUnknown'
          )})`
        : t('diagnostics.syncHealth.lastSyncNever'),
    },
  ];
  return (
    <dl
      className="space-y-1.5 text-sm text-muted-foreground"
      data-testid="connector-sync-health-outlook-readout"
    >
      {rows.map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-4">
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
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
  const { isHidden } = useHiddenSources();
  const connectors = KNOWN_CONNECTORS.filter(({ source }) => !isHidden(source));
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
        {connectors.map(({ id, labelKey }) => (
          <ConnectorRow
            key={id}
            label={tSettings(labelKey)}
            testId={`connector-sync-health-${id}`}
          >
            {id === 'appleContacts' && (
              <AppleSyncHealthRow
                health={appleHealth}
                failed={appleFailed}
                loading={appleLoading}
                t={tSettings}
              />
            )}
            {id === 'outlook' && <OutlookSyncHealthRow t={tSettings} />}
            {id !== 'appleContacts' && id !== 'outlook' && (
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
