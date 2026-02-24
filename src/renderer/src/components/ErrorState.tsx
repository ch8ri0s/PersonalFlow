// SPDX-License-Identifier: EUPL-1.2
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
  'data-testid'?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  message = 'An error occurred while loading data',
  error,
  onRetry,
  onBack,
  showDetails = false,
  'data-testid': dataTestId,
}) => {
  const errorMessage = typeof error === 'string' ? error : error?.message;

  return (
    <div
      className="flex items-center justify-center min-h-[400px] p-6"
      data-testid={dataTestId || 'error-state'}
    >
      <div
        className="max-w-md w-full text-center space-y-4"
        data-testid={
          dataTestId ? `${dataTestId}-content` : 'error-state-content'
        }
      >
        <div
          className="flex justify-center"
          data-testid={
            dataTestId
              ? `${dataTestId}-icon-container`
              : 'error-state-icon-container'
          }
        >
          <div className="rounded-full bg-destructive/10 p-3">
            <AlertCircle className="h-8 w-8 text-destructive" />
          </div>
        </div>

        <div
          className="space-y-2"
          data-testid={
            dataTestId
              ? `${dataTestId}-text-container`
              : 'error-state-text-container'
          }
        >
          <h2
            className="text-xl font-semibold"
            data-testid={
              dataTestId ? `${dataTestId}-title` : 'error-state-title'
            }
          >
            {title}
          </h2>
          <p
            className="text-sm text-muted-foreground"
            data-testid={
              dataTestId ? `${dataTestId}-message` : 'error-state-message'
            }
          >
            {message}
          </p>
          {errorMessage && (
            <p
              className="text-sm text-destructive"
              data-testid={
                dataTestId
                  ? `${dataTestId}-error-message`
                  : 'error-state-error-message'
              }
            >
              {errorMessage}
            </p>
          )}
        </div>

        {showDetails && error && typeof error !== 'string' && (
          <details
            className="text-left"
            data-testid={
              dataTestId ? `${dataTestId}-details` : 'error-state-details'
            }
          >
            <summary
              className="cursor-pointer text-sm font-medium mb-2"
              data-testid={
                dataTestId
                  ? `${dataTestId}-details-summary`
                  : 'error-state-details-summary'
              }
            >
              Error Details
            </summary>
            <pre
              className="text-xs bg-muted p-4 rounded-md overflow-auto max-h-[200px]"
              data-testid={
                dataTestId
                  ? `${dataTestId}-details-stack`
                  : 'error-state-details-stack'
              }
            >
              {error.stack || error.message}
            </pre>
          </details>
        )}

        <div
          className="flex gap-2 justify-center pt-2"
          data-testid={
            dataTestId ? `${dataTestId}-actions` : 'error-state-actions'
          }
        >
          {onBack && (
            <Button
              onClick={onBack}
              variant="outline"
              data-testid={
                dataTestId
                  ? `${dataTestId}-back-button`
                  : 'error-state-back-button'
              }
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go Back
            </Button>
          )}
          {onRetry && (
            <Button
              onClick={onRetry}
              variant="default"
              data-testid={
                dataTestId
                  ? `${dataTestId}-retry-button`
                  : 'error-state-retry-button'
              }
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Try Again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
