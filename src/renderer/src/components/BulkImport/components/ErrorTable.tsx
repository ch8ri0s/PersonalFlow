// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Table Component
 * Row errors with their reason (first 50 shown): the rows a CSV import
 * could not save, and the validation step's errors.
 */

import React from 'react';
import { useTranslation } from '../../../hooks';

interface ImportError {
  rowNumber: number;
  error: string;
}

interface ErrorTableProps {
  errors: ImportError[];
  'data-testid'?: string;
}

const MAX_ROWS = 50;
const HEADER_CELL =
  'px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider';

export const ErrorTable: React.FC<ErrorTableProps> = ({
  errors,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  return (
    <div
      data-testid={dataTestId || 'import-execution-complete-errors'}
      className="bg-card border rounded-lg overflow-hidden"
    >
      <div className="p-4 border-b">
        <h4 className="text-sm font-medium text-foreground">
          {t('bulkImport.report.errorsHeading', { count: errors.length })}
        </h4>
      </div>
      <div className="max-h-64 overflow-y-auto">
        <table
          data-testid="import-execution-complete-error-table"
          className="min-w-full divide-y divide-border"
        >
          <thead className="bg-muted sticky top-0">
            <tr>
              <th scope="col" className={HEADER_CELL}>
                {t('bulkImport.report.rowColumn')}
              </th>
              <th scope="col" className={HEADER_CELL}>
                {t('bulkImport.report.reasonColumn')}
              </th>
            </tr>
          </thead>
          <tbody className="bg-background divide-y divide-border">
            {errors.slice(0, MAX_ROWS).map((err) => (
              <tr
                // A row can carry several validation errors: row + reason is the id.
                key={`${err.rowNumber}:${err.error}`}
                data-testid={`import-execution-complete-error-row-${err.rowNumber}`}
                className="bg-background hover:bg-muted/50"
              >
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
                  #{err.rowNumber}
                </td>
                <td className="px-6 py-4 text-sm text-muted-foreground">
                  {err.error || t('bulkImport.report.unknownReason')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {errors.length > MAX_ROWS && (
          <div className="p-4 text-center text-sm text-muted-foreground bg-background">
            {t('bulkImport.report.errorsTruncated', {
              shown: MAX_ROWS,
              total: errors.length,
            })}
          </div>
        )}
      </div>
    </div>
  );
};
