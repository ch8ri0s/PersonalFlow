// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Result Summary Component
 * Displays final import statistics and success/error breakdown
 */

import React from 'react';
import { Users, CheckCircle, XCircle, TrendingUp } from 'lucide-react';

interface ImportResult {
  total_processed: number;
  successful: number;
  failed: number;
}

interface ImportResultSummaryProps {
  result: ImportResult;
  'data-testid'?: string;
}

export const ImportResultSummary: React.FC<ImportResultSummaryProps> = ({
  result,
  'data-testid': dataTestId,
}) => {
  const successRate = Math.round(
    (result.successful / result.total_processed) * 100
  );

  return (
    <div
      data-testid={dataTestId || 'import-execution-complete-summary'}
      className="grid grid-cols-1 md:grid-cols-4 gap-4"
    >
      <div
        data-testid="import-execution-complete-total"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Total</p>
            <p className="text-2xl font-bold text-foreground">
              {result.total_processed}
            </p>
          </div>
          <Users className="w-8 h-8 text-muted-foreground" />
        </div>
      </div>

      <div
        data-testid="import-execution-complete-successful"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Successful</p>
            <p className="text-2xl font-bold text-success-600 dark:text-success-400">
              {result.successful}
            </p>
          </div>
          <CheckCircle className="w-8 h-8 text-success-600 dark:text-success-400" />
        </div>
      </div>

      <div
        data-testid="import-execution-complete-failed"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Failed</p>
            <p className="text-2xl font-bold text-error-600 dark:text-error-300">
              {result.failed}
            </p>
          </div>
          <XCircle className="w-8 h-8 text-error-600 dark:text-error-500" />
        </div>
      </div>

      <div
        data-testid="import-execution-complete-success-rate"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Success Rate</p>
            <p className="text-2xl font-bold text-primary">{successRate}%</p>
          </div>
          <TrendingUp className="w-8 h-8 text-primary" />
        </div>
      </div>
    </div>
  );
};
