// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, Button } from '../../../ui';

interface EnhancementErrorViewProps {
  error: string;
  onRetry: () => void;
  dataTestId?: string;
}

export const EnhancementErrorView: React.FC<EnhancementErrorViewProps> = ({
  error,
  onRetry,
  dataTestId,
}) => {
  const testId = dataTestId
    ? `${dataTestId}-error`
    : 'inline-enhancement-error';

  return (
    <Alert
      data-testid={testId}
      className="mb-6 border-error-300 bg-error-50 dark:bg-error-950"
    >
      <AlertCircle className="w-4 h-4 text-error-600" />
      <AlertDescription className="text-error-700 dark:text-error-300">
        {error}
        <Button
          data-testid={`${testId}-retry`}
          onClick={onRetry}
          variant="ghost"
          size="sm"
          className="ml-2 h-auto p-0 text-error-700 dark:text-error-300 underline"
        >
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
};
