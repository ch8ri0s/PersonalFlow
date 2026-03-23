// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Loading Component
 * Loading state during validation
 */

import React from 'react';
import { LoadingSpinner } from '../../LoadingSpinner';

interface ValidationLoadingProps {
  'data-testid'?: string;
}

export const ValidationLoading: React.FC<ValidationLoadingProps> = ({
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={
        dataTestId ? `${dataTestId}-loading` : 'validation-results-loading'
      }
      className="space-y-6"
    >
      <div className="text-center py-12">
        <LoadingSpinner size="xl" centered={false} />
        <h3 className="text-lg font-semibold text-foreground mb-2 mt-4">
          Validating Data...
        </h3>
        <p className="text-sm text-muted-foreground">
          Checking for errors and duplicates
        </p>
      </div>
    </div>
  );
};
