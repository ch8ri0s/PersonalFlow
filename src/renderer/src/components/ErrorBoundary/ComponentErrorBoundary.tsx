// SPDX-License-Identifier: EUPL-1.2
/**
 * Component Error Boundary
 * Lightweight error boundary for individual components/widgets
 * Shows inline error UI without breaking the entire page
 *
 * @example
 * <ComponentErrorBoundary componentName="ContactCard">
 *   <ContactCard contact={contact} />
 * </ComponentErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { logger } from '../../utils/logger';
import { AlertCircle, RefreshCw } from 'lucide-react';

export interface ComponentErrorBoundaryProps {
  children: ReactNode;
  componentName?: string;
  fallback?: ReactNode;
  inline?: boolean;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

export interface ComponentErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ComponentErrorBoundary extends Component<
  ComponentErrorBoundaryProps,
  ComponentErrorBoundaryState
> {
  constructor(props: ComponentErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(
    error: Error
  ): Partial<ComponentErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    const { componentName, onError } = this.props;

    logger.error(`Component error in ${componentName || 'unknown component'}`, {
      error: error.toString(),
      componentStack: errorInfo.componentStack
        ?.split('\n')
        .slice(0, 5)
        .join('\n'),
      componentName,
    });

    if (onError) {
      onError(error, errorInfo);
    }
  }

  handleRetry = (): void => {
    this.setState({
      hasError: false,
      error: null,
    });
  };

  render(): ReactNode {
    const { hasError, error } = this.state;
    const { children, componentName, fallback, inline = false } = this.props;

    if (hasError) {
      if (fallback) {
        return fallback;
      }

      if (inline) {
        return (
          <div className="inline-flex items-center gap-2 px-3 py-2 bg-destructive/10 text-destructive rounded text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Error loading {componentName || 'component'}</span>
            <button
              onClick={this.handleRetry}
              className="ml-2 text-destructive hover:text-destructive/80 underline"
            >
              Retry
            </button>
          </div>
        );
      }

      return (
        <div className="p-4 bg-card rounded-lg border border-destructive/20">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertCircle className="w-4 h-4 text-destructive" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-foreground mb-1">
                Component Error
              </h3>
              <p className="text-sm text-muted-foreground mb-2">
                {componentName
                  ? `Failed to render ${componentName}`
                  : 'Failed to render this component'}
              </p>
              {error && (
                <p className="text-xs font-mono text-destructive/80 bg-destructive/5 p-2 rounded break-all mb-3">
                  {error.message}
                </p>
              )}
              <button
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

export default ComponentErrorBoundary;
