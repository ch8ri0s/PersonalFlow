// SPDX-License-Identifier: EUPL-1.2
/**
 * DiagnosticsPanel — read-only capture & sync health readout (Story 57.2).
 *
 * Renders the aggregate snapshot the LinkedIn Chrome extension pushes to
 * the app: extraction-source share over a bounded window, selector-failure
 * rate, offline-queue depth/overflow, plus a defensive per-connector
 * sync-health list.
 *
 * READ-ONLY: no settings writes, no KG mutations, no sync triggers. The
 * only interactive control is a refresh that re-reads the same snapshot.
 *
 * Absence is first-class and three-way:
 * - `error` → the read itself failed (inline error, frame still renders);
 * - `data === null` → the extension has never reported;
 * - `data` with a zero-capture window → reported, but nothing captured yet.
 */

import React, { FC, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle, Button } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useCaptureDiagnostics } from '../../../hooks/app/useCaptureDiagnostics';
import type { CaptureDiagnostics } from '../../../ipc/operations/linkedinOperations';
import { settingsClient } from '../../../ipc/clients';
import { useHiddenSources } from '../../../hooks/app/useHiddenSources';
import {
  CONSENT_BACKFILL_FAILURE_COUNT_KEY,
  CONSENT_BACKFILL_FAILURE_THRESHOLD,
  decodeConsentBackfillFailureCount,
} from '../../../../../services/kg/privacy/consentInterlock';
import ConnectorSyncHealthList from './diagnostics/ConnectorSyncHealthList';
import {
  computeSelectorFailureRate,
  computeSourceShare,
  isDomDriftSpike,
  totalCaptures,
} from './diagnostics/captureHealth';

type TranslateFn = (key: string, params?: Record<string, unknown>) => string;

const toPercent = (ratio: number): number => Math.round(ratio * 100);

const formatTime = (epochMs: number | null): string =>
  epochMs === null ? '' : new Date(epochMs).toLocaleString();

// --- Capture health -------------------------------------------------------

const SOURCE_ROWS = [
  { id: 'voyager', labelKey: 'diagnostics.captureHealth.sources.voyager' },
  { id: 'dom', labelKey: 'diagnostics.captureHealth.sources.dom' },
  {
    id: 'manualEdit',
    labelKey: 'diagnostics.captureHealth.sources.manualEdit',
  },
] as const;

interface SectionProps {
  data: CaptureDiagnostics;
  t: TranslateFn;
}

const CaptureHealthSection: FC<SectionProps> = ({ data, t }) => {
  const share = computeSourceShare(data.counts);
  const failureRate = computeSelectorFailureRate(
    data.selectorFailures,
    data.counts.dom
  );
  const drift = isDomDriftSpike(data.counts);

  return (
    <section
      aria-label={t('diagnostics.captureHealth.title')}
      className="rounded-lg border border-border bg-card p-4 space-y-3"
      data-testid="diagnostics-capture-health"
    >
      <h3 className="text-sm font-medium text-foreground">
        {t('diagnostics.captureHealth.title')}
      </h3>
      <p
        className="text-xs text-muted-foreground"
        data-testid="diagnostics-window-size"
      >
        {t('diagnostics.captureHealth.window', {
          window: data.window,
          count: share.total,
        })}
      </p>

      {drift && (
        /* Non-color-only status (AC8): an icon AND explicit text carry the
           warning, so it survives greyscale and color-blind rendering. */
        <Alert variant="warning" data-testid="diagnostics-drift-warning">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {t('diagnostics.captureHealth.driftWarning.title')}
          </AlertTitle>
          <AlertDescription>
            {t('diagnostics.captureHealth.driftWarning.description')}
          </AlertDescription>
        </Alert>
      )}

      <dl className="space-y-1.5 text-sm text-muted-foreground">
        {SOURCE_ROWS.map(({ id, labelKey }) => (
          <div key={id} className="flex items-center justify-between gap-4">
            <dt>{t(labelKey)}</dt>
            <dd data-testid={`diagnostics-share-${id}`}>
              {t('diagnostics.captureHealth.shareValue', {
                percent: toPercent(share[id]),
                count: data.counts[id],
              })}
            </dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4">
          <dt>{t('diagnostics.captureHealth.selectorFailureRate')}</dt>
          <dd data-testid="diagnostics-selector-failure-rate">
            {t('diagnostics.captureHealth.shareValue', {
              percent: toPercent(failureRate),
              count: data.selectorFailures,
            })}
          </dd>
        </div>
      </dl>
    </section>
  );
};

// --- Offline queue --------------------------------------------------------

const OfflineQueueSection: FC<SectionProps> = ({ data, t }) => (
  <section
    aria-label={t('diagnostics.queue.title')}
    className="rounded-lg border border-border bg-card p-4 space-y-3"
    data-testid="diagnostics-offline-queue"
  >
    <h3 className="text-sm font-medium text-foreground">
      {t('diagnostics.queue.title')}
    </h3>
    <dl className="space-y-1.5 text-sm text-muted-foreground">
      <div className="flex items-center justify-between gap-4">
        <dt>{t('diagnostics.queue.depth')}</dt>
        <dd data-testid="diagnostics-queue-depth">{data.queueDepth}</dd>
      </div>
    </dl>
    {data.overflow.totalDropped > 0 ? (
      <Alert variant="warning" data-testid="diagnostics-overflow-callout">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>{t('diagnostics.queue.overflow.title')}</AlertTitle>
        <AlertDescription>
          {t('diagnostics.queue.overflow.description', {
            count: data.overflow.totalDropped,
            time:
              formatTime(data.overflow.lastOverflowAt) ||
              t('diagnostics.queue.overflow.unknownTime'),
          })}
        </AlertDescription>
      </Alert>
    ) : (
      <p className="text-sm text-muted-foreground">
        {t('diagnostics.queue.overflow.none')}
      </p>
    )}
  </section>
);

// --- Snapshot-state switch ------------------------------------------------

interface SnapshotProps {
  data: CaptureDiagnostics | null;
  loading: boolean;
  error: string | null;
  t: TranslateFn;
}

const NoticeBlock: FC<{ testId: string; title: string; body: string }> = ({
  testId,
  title,
  body,
}) => (
  <section
    aria-label={title}
    className="rounded-lg border border-border bg-card p-4"
    data-testid={testId}
  >
    <h3 className="text-sm font-medium text-foreground">{title}</h3>
    <p className="text-sm text-muted-foreground mt-1">{body}</p>
  </section>
);

const CaptureSnapshot: FC<SnapshotProps> = ({ data, loading, error, t }) => {
  if (loading && !data) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-testid="diagnostics-loading"
      >
        {t('diagnostics.loading')}
      </p>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive" data-testid="diagnostics-error">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>{t('diagnostics.error.title')}</AlertTitle>
        <AlertDescription>
          {t('diagnostics.error.description')}
        </AlertDescription>
      </Alert>
    );
  }

  if (!data) {
    return (
      <NoticeBlock
        testId="diagnostics-not-reported"
        title={t('diagnostics.notReported.title')}
        body={t('diagnostics.notReported.description')}
      />
    );
  }

  if (totalCaptures(data.counts) === 0) {
    return (
      <>
        <NoticeBlock
          testId="diagnostics-empty"
          title={t('diagnostics.empty.title')}
          body={t('diagnostics.empty.description')}
        />
        <OfflineQueueSection data={data} t={t} />
      </>
    );
  }

  return (
    <>
      <CaptureHealthSection data={data} t={t} />
      <OfflineQueueSection data={data} t={t} />
    </>
  );
};

// --- Panel ----------------------------------------------------------------

export interface DiagnosticsPanelProps {
  'data-testid'?: string;
}

const DiagnosticsPanel: FC<DiagnosticsPanelProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings } = useTranslation();
  // Story 89.2 (AD-31): the capture snapshot comes from the LinkedIn
  // extension, so it is neither read nor shown while that source is hidden.
  const { isHidden } = useHiddenSources();
  const captureVisible = !isHidden('linkedin');
  const { data, loading, error, refresh } = useCaptureDiagnostics({
    enabled: captureVisible,
  });
  const [backfillFailures, setBackfillFailures] = useState(0);
  const [backfillReadError, setBackfillReadError] = useState(false);
  const backfillRequestRef = useRef(0);

  const loadBackfillFailures = useCallback(async () => {
    const requestId = ++backfillRequestRef.current;
    try {
      const result = await settingsClient.get({
        key: CONSENT_BACKFILL_FAILURE_COUNT_KEY,
      });
      if (requestId !== backfillRequestRef.current) return;
      if (!result.success) {
        setBackfillReadError(true);
        return;
      }

      // The backfill's own decoder: an absent counter reads as 0 (no failed
      // run yet), never as "status unavailable".
      const count = decodeConsentBackfillFailureCount(result.data);
      if (count === null) {
        setBackfillReadError(true);
        return;
      }

      setBackfillFailures(count);
      setBackfillReadError(false);
    } catch {
      if (requestId === backfillRequestRef.current) {
        setBackfillReadError(true);
      }
    }
  }, []);

  useEffect(() => {
    void loadBackfillFailures();
  }, [loadBackfillFailures]);

  const showBackfillWarning =
    backfillFailures >= CONSENT_BACKFILL_FAILURE_THRESHOLD;

  return (
    <div
      className="space-y-4"
      data-testid={dataTestId || 'diagnostics-settings-panel'}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-medium text-foreground">
            {tSettings('diagnostics.title')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {tSettings('diagnostics.description')}
          </p>
          {/* Staleness qualifier: the numbers are a snapshot pushed by the
              extension, not a live reading. */}
          {captureVisible && data && (
            <p
              className="text-xs text-muted-foreground mt-1"
              data-testid="diagnostics-last-reported"
            >
              {tSettings('diagnostics.lastReported', {
                time: formatTime(data.receivedAt),
              })}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void Promise.all([refresh(), loadBackfillFailures()]);
          }}
          disabled={loading}
          aria-label={tSettings('diagnostics.refresh')}
          data-testid="diagnostics-refresh-button"
        >
          <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
          {tSettings('diagnostics.refresh')}
        </Button>
      </div>

      {showBackfillWarning && (
        <Alert
          variant="warning"
          data-testid="diagnostics-consent-backfill-warning"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {tSettings('diagnostics.consentBackfill.title')}
          </AlertTitle>
          <AlertDescription>
            {tSettings('diagnostics.consentBackfill.description', {
              count: backfillFailures,
            })}
          </AlertDescription>
        </Alert>
      )}

      {backfillReadError && (
        <Alert
          variant="warning"
          data-testid="diagnostics-consent-backfill-unavailable"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {tSettings('diagnostics.consentBackfill.unavailableTitle')}
          </AlertTitle>
          <AlertDescription>
            {tSettings('diagnostics.consentBackfill.unavailableDescription')}
          </AlertDescription>
        </Alert>
      )}

      {captureVisible && (
        <CaptureSnapshot
          data={data}
          loading={loading}
          error={error}
          t={tSettings}
        />
      )}

      <ConnectorSyncHealthList />
    </div>
  );
};

export default DiagnosticsPanel;
