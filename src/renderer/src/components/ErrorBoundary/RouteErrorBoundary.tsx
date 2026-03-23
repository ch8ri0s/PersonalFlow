// SPDX-License-Identifier: EUPL-1.2
/**
 * Route Error Boundary
 * Specialized error boundary for route-level errors
 * Shows a page-level error UI with navigation options
 *
 * @example
 * <RouteErrorBoundary>
 *   <ContactsPage />
 * </RouteErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { logger } from '../../utils/logger';
import { Home, RefreshCw, AlertTriangle } from 'lucide-react';

export interface RouteErrorBoundaryProps {
  children: ReactNode;
  routeName?: string;
  onNavigateHome?: () => void;
}

export interface RouteErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  constructor(props: RouteErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(
    error: Error
  ): Partial<RouteErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const { routeName } = this.props;

    logger.error(`Route error in ${routeName || 'unknown route'}`, {
      error: error.toString(),
      componentStack: errorInfo.componentStack,
      routeName,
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
  };

  handleGoHome = (): void => {
    if (this.props.onNavigateHome) {
      this.props.onNavigateHome();
    } else {
      window.location.href = '/';
    }
  };

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state;
    const { children, routeName } = this.props;

    if (hasError) {
      return (
        <div className="flex items-center justify-center min-h-[calc(100vh-4rem)] p-6">
          <div className="max-w-lg w-full">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-destructive/10 mb-4">
                <AlertTriangle className="w-8 h-8 text-destructive" />
              </div>
              <h1 className="text-2xl font-bold text-foreground mb-2">
                Page Error
              </h1>
              <p className="text-muted-foreground">
                {routeName
                  ? `There was a problem loading the ${routeName} page`
                  : 'There was a problem loading this page'}
              </p>
            </div>

            {error && (
              <div className="mb-6 p-4 bg-destructive/5 rounded-lg border border-destructive/20">
                <h3 className="text-sm font-semibold text-destructive mb-2">
                  Error Details
                </h3>
                <p className="text-sm font-mono text-destructive/80 break-all">
                  {error.toString()}
                </p>
              </div>
            )}

            {process.env.NODE_ENV === 'development' && errorInfo && (
              <details className="mb-6 p-4 bg-muted rounded-lg">
                <summary className="text-sm font-medium cursor-pointer hover:text-foreground">
                  Component Stack Trace
                </summary>
                <pre className="mt-3 text-xs overflow-auto max-h-60 whitespace-pre-wrap break-all">
                  {errorInfo.componentStack}
                </pre>
              </details>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={this.handleRetry}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors font-medium"
              >
                <RefreshCw className="w-4 h-4" />
                Try Again
              </button>
              <button
                onClick={this.handleGoHome}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors font-medium"
              >
                <Home className="w-4 h-4" />
                Go Home
              </button>
            </div>

            <div className="mt-6 text-center">
              <button
                onClick={() => window.location.reload()}
                className="text-sm text-muted-foreground hover:text-foreground underline"
              >
                Reload Application
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

export default RouteErrorBoundary;
