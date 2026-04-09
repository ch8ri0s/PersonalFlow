// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Table Component
 * Displays import errors in a scrollable table
 */

import React from 'react';

interface ImportError {
  row_number: number;
  error: string;
}

interface ErrorTableProps {
  errors: ImportError[];
  'data-testid'?: string;
}

export const ErrorTable: React.FC<ErrorTableProps> = ({
  errors,
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId || 'import-execution-complete-errors'}
      className="bg-card border border rounded-lg overflow-hidden"
    >
      <div className="p-4 border-b border">
        <h4 className="text-sm font-medium text-foreground">
          Import Errors ({errors.length})
        </h4>
      </div>
      <div className="max-h-64 overflow-y-auto">
        <table
          data-testid="import-execution-complete-error-table"
          className="min-w-full divide-y divide-border"
        >
          <thead className="bg-muted sticky top-0">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Row
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Error
              </th>
            </tr>
          </thead>
          <tbody className="bg-background divide-y divide-border">
            {errors.slice(0, 50).map((err) => (
              <tr
                // row_number is unique per CSV row and stable across
                // re-renders. Avoids the project-wide ban on index-based
                // React keys (CLAUDE.md). We include the error text in
                // the key so two distinct errors on the same row (rare
                // but possible) still render as distinct <tr>s.
                key={`err-${err.row_number}-${err.error}`}
                data-testid={`import-execution-complete-error-row-${err.row_number}`}
                className="bg-background hover:bg-muted/50"
              >
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
                  #{err.row_number}
                </td>
                <td className="px-6 py-4 text-sm text-muted-foreground">
                  {err.error}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {errors.length > 50 && (
          <div className="p-4 text-center text-sm text-muted-foreground bg-background">
            Showing first 50 of {errors.length} errors
          </div>
        )}
      </div>
    </div>
  );
};
