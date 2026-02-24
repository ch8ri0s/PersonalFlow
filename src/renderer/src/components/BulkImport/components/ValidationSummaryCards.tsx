// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Summary Cards Component
 * Grid of cards showing validation statistics
 */

import React from 'react';
import { Users, CheckCircle, AlertCircle, AlertTriangle } from 'lucide-react';

interface ValidationResult {
  valid_count: number;
  error_count: number;
  duplicate_count: number;
}

interface ValidationSummaryCardsProps {
  validationResult: ValidationResult;
  'data-testid'?: string;
}

export const ValidationSummaryCards: React.FC<ValidationSummaryCardsProps> = ({
  validationResult,
  'data-testid': dataTestId,
}) => {
  const totalRows = validationResult.valid_count + validationResult.error_count;

  return (
    <div
      data-testid={dataTestId || 'validation-results-summary'}
      className="grid grid-cols-1 md:grid-cols-4 gap-4"
    >
      <div
        data-testid="validation-results-total"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Total Rows</p>
            <p className="text-2xl font-bold text-foreground">{totalRows}</p>
          </div>
          <Users className="w-8 h-8 text-muted-foreground" />
        </div>
      </div>

      <div
        data-testid="validation-results-valid"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Valid</p>
            <p className="text-2xl font-bold text-green-600 dark:text-green-400">
              {validationResult.valid_count}
            </p>
          </div>
          <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-500" />
        </div>
      </div>

      <div
        data-testid="validation-results-errors"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Errors</p>
            <p className="text-2xl font-bold text-red-600 dark:text-red-400">
              {validationResult.error_count}
            </p>
          </div>
          <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-500" />
        </div>
      </div>

      <div
        data-testid="validation-results-duplicates"
        className="bg-card border border rounded-lg p-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">Duplicates</p>
            <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
              {validationResult.duplicate_count}
            </p>
          </div>
          <AlertTriangle className="w-8 h-8 text-yellow-600 dark:text-yellow-500" />
        </div>
      </div>
    </div>
  );
};
