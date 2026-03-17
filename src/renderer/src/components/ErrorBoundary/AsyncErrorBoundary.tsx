// SPDX-License-Identifier: EUPL-1.2
/**
 * Async Error Boundary
 * Specialized error boundary for async operations with loading states
 * Useful for data fetching components
 *
 * @example
 * <AsyncErrorBoundary
 *   isLoading={isLoading}
 *   loadingFallback={<Spinner />}
 * >
 *   <DataComponent />
 * </AsyncErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { logger } from '../../utils/logger';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';

export interface AsyncErrorBoundaryProps {
  children: ReactNode;
  isLoading?: boolean;
  loadingFallback?: ReactNode;
  errorTitle?: string;
  errorMessage?: string;
  onRetry?: () => void;
  showRetry?: boolean;
}

export interface AsyncErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class AsyncErrorBoundary extends Component<
  AsyncErrorBoundaryProps,
  AsyncErrorBoundaryState
> {
  constructor(props: AsyncErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(
    error: Error
  ): Partial<AsyncErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logger.error('Async component error', {
      error: error.toString(),
      componentStack: errorInfo.componentStack,
      errorInfo,
    });

    this.setState({
      errorInfo,
    });
  }

  handleRetry = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });

    if (this.props.onRetry) {
      this.props.onRetry();
    }
  };

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state;
    const {
      children,
      isLoading,
      loadingFallback,
      errorTitle = 'Failed to load data',
      errorMessage = 'An error occurred while loading this content',
      showRetry = true,
    } = this.props;

    if (isLoading) {
      if (loadingFallback) {
        return loadingFallback;
      }

      return (
        <div className="flex items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">Loading...</p>
          </div>
        </div>
      );
    }

    if (hasError) {
      return (
        <div className="p-6 bg-card rounded-lg border border-border">
          <div className="flex items-start gap-4">
            <div className="flex-shrink-0">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-destructive" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-semibold text-foreground mb-1">
                {errorTitle}
              </h3>
              <p className="text-sm text-muted-foreground mb-3">
                {errorMessage}
              </p>

              {error && (
                <div className="mb-4 p-3 bg-destructive/5 rounded border border-destructive/20">
                  <p className="text-xs font-mono text-destructive break-all">
                    {error.message}
                  </p>
                </div>
              )}

              {process.env.NODE_ENV === 'development' && errorInfo && (
                <details className="mb-4">
                  <summary className="text-xs font-medium text-muted-foreground cursor-pointer hover:text-foreground">
                    Stack Trace
                  </summary>
                  <pre className="mt-2 p-2 bg-muted rounded text-xs overflow-auto max-h-32">
                    {errorInfo.componentStack}
                  </pre>
                </details>
              )}

              {showRetry && (
                <button
                  onClick={this.handleRetry}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors text-sm font-medium"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

export default AsyncErrorBoundary;
