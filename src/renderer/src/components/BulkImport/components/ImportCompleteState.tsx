// SPDX-License-Identifier: EUPL-1.2

/**
 * Import Complete State Component
 * The CSV import report (Story 93.5): added, merged, skipped and the rows
 * that failed, from the normalized `bulk-import:execute` result, and that the
 * user stopped it early when they did (DW-1132). The page
 * offers "View contacts" and "Import another file"; the onboarding dialog
 * offers Close only (it must not mount the shell).
 */

import React, { useEffect, useRef } from 'react';
import { CheckCircle, AlertCircle } from 'lucide-react';
import { useTranslation } from '../../../hooks';
import { ImportResultSummary } from './ImportResultSummary';
import { ErrorTable } from './ErrorTable';
import type { CsvImportReport } from '../hooks/useImportExecution';

interface ImportCompleteStateProps {
  result: Pick<
    CsvImportReport,
    'totalProcessed' | 'added' | 'merged' | 'skipped' | 'failed' | 'errors'
  > &
    Partial<Pick<CsvImportReport, 'cancelled'>>;
  onViewContacts?: () => void;
  onImportAnother?: () => void;
  onClose?: () => void;
  'data-testid'?: string;
}

const SECONDARY_BUTTON =
  'px-4 py-2 border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50';
const PRIMARY_BUTTON =
  'px-4 py-2 rounded-lg text-sm font-medium text-action-primary-foreground bg-action-primary hover:bg-action-primary/90';

const ReportOutcome: React.FC<{
  result: ImportCompleteStateProps['result'];
}> = ({ result }) => {
  const { t } = useTranslation();
  if (result.failed === 0) {
    return (
      <div
        data-testid="import-execution-complete-success"
        className="flex items-start space-x-2 p-4 bg-success-600/10 border border-success-600/30 rounded-lg"
      >
        <CheckCircle
          aria-hidden="true"
          className="w-5 h-5 text-success-600 dark:text-success-400 flex-shrink-0 mt-0.5"
        />
        <p className="flex-1 text-sm font-medium text-foreground">
          {result.added > 0
            ? t('bulkImport.report.added', { count: result.added })
            : t('bulkImport.report.noneAdded')}
        </p>
      </div>
    );
  }
  return (
    <div
      data-testid="import-execution-complete-warning"
      className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
    >
      <AlertCircle
        aria-hidden="true"
        className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5"
      />
      <div className="flex-1">
        <p className="text-sm font-medium text-foreground">
          {t('bulkImport.report.partialTitle', { count: result.failed })}
        </p>
        <p className="text-sm text-muted-foreground mt-1">
          {result.added + result.merged > 0
            ? t('bulkImport.report.partialDetail')
            : t('bulkImport.report.noneImported')}
        </p>
      </div>
    </div>
  );
};

export const ImportCompleteState: React.FC<ImportCompleteStateProps> = ({
  result,
  onViewContacts,
  onImportAnother,
  onClose,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  // The progress view unmounts: move focus here so it never drops to the body.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-complete` : 'import-execution-complete'
      }
      className="space-y-6"
    >
      <div
        data-testid="import-execution-complete-header"
        className="text-center"
      >
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold text-foreground outline-none"
        >
          {t('bulkImport.report.title')}
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          {t('bulkImport.report.processed', { count: result.totalProcessed })}
        </p>
      </div>

      <ImportResultSummary result={result} />
      {result.cancelled && (
        <div
          role="status"
          data-testid="import-execution-complete-stopped"
          className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
        >
          <AlertCircle
            aria-hidden="true"
            className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5"
          />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              {t('bulkImport.report.stoppedTitle')}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {t('bulkImport.report.stoppedDetail')}
            </p>
          </div>
        </div>
      )}
      <ReportOutcome result={result} />
      {result.errors.length > 0 && <ErrorTable errors={result.errors} />}

      <div className="flex justify-between gap-2 pt-4">
        {onViewContacts && (
          <button
            type="button"
            data-testid="import-execution-complete-view-contacts"
            onClick={onViewContacts}
            className={SECONDARY_BUTTON}
          >
            {t('bulkImport.report.viewContacts')}
          </button>
        )}
        {onImportAnother && (
          <button
            type="button"
            data-testid="import-execution-complete-import-another"
            onClick={onImportAnother}
            className={PRIMARY_BUTTON}
          >
            {t('bulkImport.report.importAnother')}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            data-testid="import-execution-complete-close"
            onClick={onClose}
            className={`${PRIMARY_BUTTON} ml-auto`}
          >
            {t('bulkImport.report.close')}
          </button>
        )}
      </div>
    </div>
  );
};
