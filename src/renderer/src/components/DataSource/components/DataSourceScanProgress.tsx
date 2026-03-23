// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceScanProgress - Generic scan progress display
 * Story 5.10 Task 4.4: Shows progress bar and scan metrics.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { DataSourceScanProgress as ScanProgressType } from '../../../hooks/integrations/useDataSourceScan';

interface DataSourceScanProgressProps {
  sourceId: string;
  progress: ScanProgressType;
}

export const DataSourceScanProgress: React.FC<DataSourceScanProgressProps> = ({
  sourceId,
  progress,
}) => {
  const { t } = useTranslation();

  if (progress.status !== 'scanning') {
    return null;
  }

  const percentage =
    progress.totalEmails > 0
      ? Math.round((progress.scannedEmails / progress.totalEmails) * 100)
      : 0;

  return (
    <div
      className="space-y-2 py-2"
      data-testid={`datasource-${sourceId}-scan-progress`}
    >
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {t(`datasource.${sourceId}.scanProgress`, {
            scanned: progress.scannedEmails,
            total: progress.totalEmails,
            defaultValue: `Scanning: ${progress.scannedEmails}/${progress.totalEmails}`,
          })}
        </span>
        {progress.estimatedRemainingSeconds &&
          progress.estimatedRemainingSeconds > 0 && (
            <span>
              {Math.ceil(progress.estimatedRemainingSeconds)}s remaining
            </span>
          )}
      </div>
      <div className="w-full bg-muted rounded-full h-2">
        <div
          className="bg-primary rounded-full h-2 transition-all"
          style={{ width: `${percentage}%` }}
          role="progressbar"
          aria-valuenow={percentage}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span>
          {t(`datasource.${sourceId}.discoveredContacts`, {
            count: progress.discoveredContacts,
            defaultValue: `${progress.discoveredContacts} contacts discovered`,
          })}
        </span>
        {progress.duplicatesSkipped > 0 && (
          <span>
            {t(`datasource.${sourceId}.duplicatesSkipped`, {
              count: progress.duplicatesSkipped,
              defaultValue: `${progress.duplicatesSkipped} duplicates skipped`,
            })}
          </span>
        )}
      </div>
    </div>
  );
};
