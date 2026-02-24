// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Loading Component
 * Loading state during validation
 */

import React from 'react';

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
        <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-primary mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-foreground mb-2">
          Validating Data...
        </h3>
        <p className="text-sm text-muted-foreground">
          Checking for errors and duplicates
        </p>
      </div>
    </div>
  );
};
