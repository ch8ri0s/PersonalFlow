// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Breakdown Panel Component
 * Displays errors by type with filtering
 */

import React from 'react';
import { Download } from 'lucide-react';
import { ErrorTable } from './ErrorTable';
import { ErrorFilterButtons } from './ErrorFilterButtons';
import { ValidationError, groupErrorsByType } from '../utils/errorHelpers';

interface ErrorBreakdownPanelProps {
  errors: ValidationError[];
  selectedErrorType: string | null;
  onSelectErrorType: (type: string | null) => void;
  onDownloadReport: () => void;
  'data-testid'?: string;
}

export const ErrorBreakdownPanel: React.FC<ErrorBreakdownPanelProps> = ({
  errors,
  selectedErrorType,
  onSelectErrorType,
  onDownloadReport,
  'data-testid': dataTestId,
}) => {
  const errorGroups = groupErrorsByType(errors);
  const filteredErrors = errors.filter(
    (e) => !selectedErrorType || e.error_type === selectedErrorType
  );

  return (
    <div
      data-testid={dataTestId || 'validation-results-error-breakdown'}
      className="bg-card border border rounded-lg overflow-hidden"
    >
      <div className="p-4 border-b border">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-foreground">
            Error Breakdown
          </h4>
          <button
            data-testid="validation-results-download-report"
            onClick={onDownloadReport}
            className="inline-flex items-center px-3 py-1.5 border border rounded-lg text-xs font-medium text-foreground bg-background hover:bg-muted/50"
          >
            <Download className="w-4 h-4 mr-1.5" />
            Download Report
          </button>
        </div>

        <ErrorFilterButtons
          errors={errors}
          errorGroups={errorGroups}
          selectedErrorType={selectedErrorType}
          onSelectErrorType={onSelectErrorType}
        />
      </div>

      <ErrorTable
        errors={filteredErrors.map((e) => ({
          row_number: e.row_number,
          error: e.error_message,
        }))}
      />
    </div>
  );
};
