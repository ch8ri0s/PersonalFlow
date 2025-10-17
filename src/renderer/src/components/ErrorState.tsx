/* eslint-disable complexity */
/* Error state component with multiple conditional rendering paths */

import React from 'react';
import { AlertCircle, RefreshCw, ArrowLeft } from 'lucide-react';
import { Button } from './ui';

interface ErrorStateProps {
  title?: string;
  message?: string;
  error?: Error | string;
  onRetry?: () => void;
  onBack?: () => void;
  showDetails?: boolean;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  message = 'An error occurred while loading data',
  error,
  onRetry,
  onBack,
  showDetails = false
}) => {
  const errorMessage = typeof error === 'string' ? error : error?.message;

  return (
    <div className="flex items-center justify-center min-h-[400px] p-6">
      <div className="max-w-md w-full text-center space-y-4">
        <div className="flex justify-center">
          <div className="rounded-full bg-destructive/10 p-3">
            <AlertCircle className="h-8 w-8 text-destructive" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{message}</p>
          {errorMessage && (
            <p className="text-sm text-destructive">{errorMessage}</p>
          )}
        </div>

        {showDetails && error && typeof error !== 'string' && (
          <details className="text-left">
            <summary className="cursor-pointer text-sm font-medium mb-2">
              Error Details
            </summary>
            <pre className="text-xs bg-muted p-4 rounded-md overflow-auto max-h-[200px]">
              {error.stack || error.message}
            </pre>
          </details>
        )}

        <div className="flex gap-2 justify-center pt-2">
          {onBack && (
            <Button onClick={onBack} variant="outline">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go Back
            </Button>
          )}
          {onRetry && (
            <Button onClick={onRetry} variant="default">
              <RefreshCw className="h-4 w-4 mr-2" />
              Try Again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
