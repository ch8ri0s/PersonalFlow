// SPDX-License-Identifier: EUPL-1.2
/**
 * OutlookSyncHealthBlock — the read-only Outlook sync-health readout
 * (Story 54.3), shown under "Sync now" in the integration detail dialog.
 *
 * Every value is a labelled text row (a `<dl>`), never a color alone:
 * last completed sync, cursor state, folders tracked, open conflicts,
 * quarantined contacts, photos pending and the last full resync with its
 * reason. It reloads whenever `refreshKey` changes (after each sync run).
 */
import React, { useEffect, useState } from 'react';
import { outlookClient } from '../../../ipc/clients';
import type {
  OutlookResyncReason,
  OutlookSyncHealth,
} from '../../../ipc/operations/outlookOperations';
import { useTranslation } from '../../../hooks';

type Translate = (key: string, params?: Record<string, unknown>) => string;

const KEY = 'integrations.outlook.health';

const RESYNC_REASON_KEYS = new Map<OutlookResyncReason, string>([
  ['token-expired', `${KEY}.resyncReasonTokenExpired`],
  ['folder-removed', `${KEY}.resyncReasonFolderRemoved`],
]);

function formatTime(value: string | null, never: string): string {
  return value ? new Date(value).toLocaleString() : never;
}

interface HealthRow {
  id: string;
  label: string;
  value: string;
}

function healthRows(health: OutlookSyncHealth, t: Translate): HealthRow[] {
  const resync = health.lastResyncAt
    ? t(`${KEY}.lastResyncValue`, {
        time: formatTime(health.lastResyncAt, ''),
        reason: t(
          (health.lastResyncReason &&
            RESYNC_REASON_KEYS.get(health.lastResyncReason)) ??
            `${KEY}.resyncReasonUnknown`
        ),
      })
    : t(`${KEY}.lastResyncNever`);
  return [
    {
      id: 'last-sync',
      label: t(`${KEY}.lastSync`),
      value: formatTime(health.lastCompletedAt, t(`${KEY}.never`)),
    },
    {
      id: 'cursor',
      label: t(`${KEY}.cursor`),
      value: health.hasCursor
        ? t(`${KEY}.cursorPresent`)
        : t(`${KEY}.cursorAbsent`),
    },
    {
      id: 'folders',
      label: t(`${KEY}.folders`),
      value: String(health.foldersWithDeltaLink),
    },
    {
      id: 'conflicts',
      label: t(`${KEY}.conflicts`),
      value: String(health.openConflicts),
    },
    {
      id: 'quarantined',
      label: t(`${KEY}.quarantined`),
      value: String(health.quarantined),
    },
    {
      id: 'photos',
      label: t(`${KEY}.photosPending`),
      value: String(health.photosPending),
    },
    { id: 'resync', label: t(`${KEY}.lastResync`), value: resync },
  ];
}

export interface OutlookSyncHealthBlockProps {
  /** Changes after every sync run, to reload the readout. */
  refreshKey?: unknown;
}

export const OutlookSyncHealthBlock: React.FC<OutlookSyncHealthBlockProps> = ({
  refreshKey,
}) => {
  const { tSettings } = useTranslation();
  const [health, setHealth] = useState<OutlookSyncHealth | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // Per-effect flag: a slower response from an earlier load must never
    // overwrite the readout of a newer one.
    let active = true;
    void outlookClient
      .getSyncHealth()
      .then((result) => {
        if (!active) return;
        setHealth(result.success ? (result.data ?? null) : null);
        setFailed(!result.success || !result.data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  return (
    <section
      aria-labelledby="outlook-sync-health-title"
      className="space-y-1.5"
      data-testid="outlook-sync-health"
    >
      <h5
        id="outlook-sync-health-title"
        className="text-xs font-medium text-foreground"
      >
        {tSettings(`${KEY}.title`)}
      </h5>
      {health ? (
        <dl
          className="space-y-1 text-xs text-muted-foreground"
          data-testid="outlook-sync-health-readout"
        >
          {healthRows(health, tSettings).map((row) => (
            <div
              key={row.id}
              className="flex items-center justify-between gap-4"
              data-testid={`outlook-sync-health-${row.id}`}
            >
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p
          className="text-xs text-muted-foreground"
          data-testid="outlook-sync-health-unavailable"
        >
          {failed
            ? tSettings(`${KEY}.unavailable`)
            : tSettings(`${KEY}.loading`)}
        </p>
      )}
    </section>
  );
};
