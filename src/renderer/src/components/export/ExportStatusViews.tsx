// SPDX-License-Identifier: EUPL-1.2
/**
 * Export status views: Progress / Success / Error.
 * Story 10.2: Extracted from ExportDialogViews to satisfy max-lines rule.
 */
import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { DialogFooter, Button, Progress } from '../../ui';
import { useTranslation } from '../../hooks';
import { LoadingSpinner } from '../LoadingSpinner';
import type { ExportFormat } from '../../hooks/export/useExport';

// ==================== ProgressView ====================

export interface ProgressViewProps {
  progress: {
    current: number;
    total: number;
    percentage: number;
    phase: string;
  } | null;
}

export const ProgressView: React.FC<ProgressViewProps> = ({ progress }) => {
  const { t } = useTranslation();

  return (
    <div
      className="py-8 space-y-4"
      data-testid="export-progress"
      aria-live="polite"
    >
      <div className="flex items-center justify-center">
        <LoadingSpinner size="md" centered={false} decorative />
      </div>
      <div className="text-center">
        <p className="font-medium">
          {t('export.exporting', { defaultValue: 'Exporting contacts...' })}
        </p>
        {progress && (
          <>
            <p className="text-sm text-muted-foreground mt-1">
              {t('export.progressDetail', {
                current: progress.current,
                total: progress.total,
                defaultValue: `${progress.current} of ${progress.total} contacts`,
              })}
            </p>
            <Progress value={progress.percentage} className="mt-3" />
          </>
        )}
      </div>
    </div>
  );
};

// ==================== SuccessView ====================

export interface SuccessViewProps {
  count: number;
  path: string;
  format: ExportFormat;
  onClose: () => void;
}

export const SuccessView: React.FC<SuccessViewProps> = ({
  count,
  path,
  format,
  onClose,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="py-6 space-y-3 text-center" data-testid="export-success">
        <CheckCircle2
          className="h-12 w-12 text-success-600 mx-auto"
          aria-hidden="true"
        />
        <p className="font-medium text-lg">
          {t('export.successTitle', { defaultValue: 'Export Complete' })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t('export.successDetail', {
            count,
            format: format?.toUpperCase() ?? '',
            defaultValue: `Successfully exported ${count} contact(s) as ${format?.toUpperCase() ?? ''}.`,
          })}
        </p>
        <p className="text-xs text-muted-foreground break-all">{path}</p>
      </div>
      <DialogFooter>
        <Button onClick={onClose} data-testid="export-done">
          {t('common.done', { defaultValue: 'Done' })}
        </Button>
      </DialogFooter>
    </>
  );
};

// ==================== ErrorView ====================

export interface ErrorViewProps {
  error: string;
  onRetry: () => void;
  onClose: () => void;
}

export const ErrorView: React.FC<ErrorViewProps> = ({
  error,
  onRetry,
  onClose,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="py-6 space-y-3 text-center" data-testid="export-error">
        <AlertCircle
          className="h-12 w-12 text-destructive mx-auto"
          aria-hidden="true"
        />
        <p className="font-medium text-lg">
          {t('export.errorTitle', { defaultValue: 'Export Failed' })}
        </p>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('common.cancel', { defaultValue: 'Cancel' })}
        </Button>
        <Button onClick={onRetry}>
          {t('export.retry', { defaultValue: 'Retry' })}
        </Button>
      </DialogFooter>
    </>
  );
};
