// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface LoadingSpinnerProps {
  'data-testid'?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  'data-testid': dataTestId,
}) => {
  return (
    <div
      className="flex justify-center items-center"
      data-testid={dataTestId || 'loading-spinner'}
    >
      <div
        className="animate-spin rounded-full h-32 w-32 border-t-2 border-b-2 border-gray-900"
        data-testid={
          dataTestId ? `${dataTestId}-spinner` : 'loading-spinner-spinner'
        }
      ></div>
    </div>
  );
};
