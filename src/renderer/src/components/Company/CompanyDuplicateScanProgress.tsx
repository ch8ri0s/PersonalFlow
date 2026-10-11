// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — determinate progress for an in-flight company duplicate scan.
 */
import React from 'react';
import { Progress } from '../../ui';
import type { DuplicateScanProgress } from '../../hooks/domain/useDuplicateScanProgress';

type TranslationFn = (key: string, params?: Record<string, unknown>) => string;

interface CompanyDuplicateScanProgressProps {
  t: TranslationFn;
  progress: DuplicateScanProgress;
}

export const CompanyDuplicateScanProgress: React.FC<
  CompanyDuplicateScanProgressProps
> = ({ t, progress }) => (
  <div className="mt-4" data-testid="company-duplicate-scan-progress">
    <Progress value={progress.percent} aria-label={t('aria.scanProgress')} />
    <p
      className="mt-1 text-center text-xs text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      {progress.stage
        ? t('scanProgressStatusWithStage', {
            percent: progress.percent,
            stage: progress.stage,
          })
        : t('scanProgressStatus', { percent: progress.percent })}
    </p>
  </div>
);
