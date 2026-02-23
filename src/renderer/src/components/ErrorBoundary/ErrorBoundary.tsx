// SPDX-License-Identifier: EUPL-1.2
/**
 * Base Error Boundary Component
 * Catches JavaScript errors anywhere in the child component tree,
 * logs those errors, and displays a fallback UI
 *
 * @example
 * <ErrorBoundary>
 *   <App />
 * </ErrorBoundary>
 *
 * @example
 * <ErrorBoundary
 *   fallback={<CustomErrorUI />}
 *   onError={(error, errorInfo) => logToService(error, errorInfo)}
 * >
 *   <MyComponent />
 * </ErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { logger } from '../../utils/logger';
import {
  sanitizeErrorForDisplay,
  sanitizeComponentStack,
  getSafeErrorContext,
  isSafeToDisplay,
} from '../../../../utils/security';

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  resetKeys?: Array<string | number>;
  onReset?: () => void;
  reportError?: (
    error: Error,
    errorInfo: ErrorInfo,
    context: Record<string, any>
  ) => void;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Get safe error context for reporting
    const safeContext = getSafeErrorContext(error, {
      ...errorInfo,
      componentStack: errorInfo.componentStack ?? undefined,
    });

    // Log error with sanitized information
    logger.error('ErrorBoundary caught an error', {
      ...safeContext,
      fullError:
        process.env.NODE_ENV === 'development' ? error.toString() : undefined,
      componentStack:
        process.env.NODE_ENV === 'development'
          ? errorInfo.componentStack
          : undefined,
    });

    this.setState({
      errorInfo,
    });

    // Call custom error handler if provided
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // Call reporting callback if provided
    if (this.props.reportError) {
      this.props.reportError(error, errorInfo, safeContext);
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    const { resetKeys } = this.props;
    const { hasError } = this.state;

    if (hasError && resetKeys) {
      const hasResetKeysChanged = resetKeys.some(
        (key, index) => prevProps.resetKeys?.[index] !== key
      );

      if (hasResetKeysChanged) {
        this.reset();
      }
    }
  }

  reset = (): void => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
    });

    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state;
    const { children, fallback } = this.props;

    if (hasError) {
      if (fallback) {
        return fallback;
      }

      return (
        <div className="flex items-center justify-center min-h-screen bg-background">
          <div className="max-w-md p-6 bg-card rounded-lg shadow-lg border border-border">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <svg
                  className="w-6 h-6 text-destructive"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  Something went wrong
                </h2>
                <p className="text-sm text-muted-foreground">
                  An unexpected error occurred
                </p>
              </div>
            </div>

            {error && (
              <div className="mb-4 p-3 bg-destructive/5 rounded border border-destructive/20">
                <p className="text-sm font-mono text-destructive break-all">
                  {isSafeToDisplay(error)
                    ? sanitizeErrorForDisplay(error)
                    : 'An error occurred. Please try again.'}
                </p>
              </div>
            )}

            {process.env.NODE_ENV === 'development' && error && (
              <details className="mb-4">
                <summary className="text-sm font-medium text-muted-foreground cursor-pointer hover:text-foreground">
                  Full Error Details (Development Only)
                </summary>
                <pre className="mt-2 p-3 bg-muted rounded text-xs overflow-auto max-h-40">
                  {error.toString()}
                  {error.stack && '\n\n' + error.stack}
                </pre>
              </details>
            )}

            {process.env.NODE_ENV === 'development' && errorInfo && (
              <details className="mb-4">
                <summary className="text-sm font-medium text-muted-foreground cursor-pointer hover:text-foreground">
                  Component Stack (Development Only)
                </summary>
                <pre className="mt-2 p-3 bg-muted rounded text-xs overflow-auto max-h-40">
                  {sanitizeComponentStack(
                    errorInfo.componentStack ?? '',
                    false
                  )}
                </pre>
              </details>
            )}

            <div className="flex gap-2">
              <button
                onClick={this.reset}
                className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
              >
                Try Again
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-muted text-muted-foreground rounded hover:bg-muted/80 transition-colors"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

export default ErrorBoundary;
