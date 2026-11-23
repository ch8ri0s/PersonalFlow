// SPDX-License-Identifier: EUPL-1.2
/**
 * Route Error Boundary
 * Specialized error boundary for route-level errors
 * Shows a page-level error UI with navigation options
 *
 * Renders inside a router. By default the fallback fills its container (the
 * shell's content slot), so the chrome stays usable; shell-less routes pass
 * `fill="screen"` for a full-window fallback. Go home goes to `/` in Classic
 * mode through `navigateClassic('/')` — never `window.location.href` (Story
 * 86.3), and never onto the graph from a shell-less route under a stored
 * Graph mode (Story 86.7) — and the error clears on every navigation (a new
 * `location.key`), so navigating away — or re-clicking the current page —
 * renders the page again.
 *
 * @example
 * <RouteErrorBoundary>
 *   <ContactsPage />
 * </RouteErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useUIStore } from '../../stores/uiStore';
import { Home, RefreshCw, AlertTriangle } from 'lucide-react';

const HOME_PATH = '/';

/** Fallback sizing: the shell's content slot, or the whole window. */
const FILL_CLASS = {
  slot: 'h-full',
  screen: 'min-h-[calc(100vh-4rem)]',
} as const;

export interface RouteErrorBoundaryProps {
  children: ReactNode;
  routeName?: string;
  /** Overrides the default Go home (`navigateClassic('/')`). */
  onNavigateHome?: () => void;
  /**
   * `slot` (default) fills the shell's content slot; `screen` fills the
   * window, for shell-less routes that have no sized ancestor.
   */
  fill?: keyof typeof FILL_CLASS;
}

export interface RouteErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  /** The `resetKey` the current state belongs to. */
  resetKey: string;
}

interface RouteErrorBoundaryInnerProps extends RouteErrorBoundaryProps {
  /** The current `location.key`; a change (any navigation) clears an error. */
  resetKey: string;
  /** Classic mode on `/`, through `navigateClassic`. */
  navigateHome: () => void;
  /** Translator from the wrapper: a class component cannot call the hook. */
  t: (key: string, options?: Record<string, unknown>) => string;
}

class RouteErrorBoundaryInner extends Component<
  RouteErrorBoundaryInnerProps,
  RouteErrorBoundaryState
> {
  constructor(props: RouteErrorBoundaryInnerProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      resetKey: props.resetKey,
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

  /**
   * A navigation clears the error before the next page renders. The same
   * boundary instance serves every sibling route, so without this an error
   * would outlive the navigation away from the page that threw.
   */
  static getDerivedStateFromProps(
    props: RouteErrorBoundaryInnerProps,
    state: RouteErrorBoundaryState
  ): Partial<RouteErrorBoundaryState> | null {
    if (props.resetKey === state.resetKey) return null;
    return {
      hasError: false,
      error: null,
      errorInfo: null,
      resetKey: props.resetKey,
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
    const { onNavigateHome, navigateHome } = this.props;
    if (onNavigateHome) {
      onNavigateHome();
    } else {
      navigateHome();
    }
  };

  render(): ReactNode {
    const { hasError, error, errorInfo } = this.state;
    const { children, routeName, fill = 'slot', t } = this.props;

    if (hasError) {
      return (
        <div
          className={`flex items-center justify-center ${FILL_CLASS[fill]} p-6`}
          data-testid="route-error-fallback"
        >
          <div className="max-w-lg w-full">
            <div className="text-center mb-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-destructive/10 mb-4">
                <AlertTriangle className="w-8 h-8 text-destructive" />
              </div>
              <h1 className="text-2xl font-bold text-foreground mb-2">
                {t('errors.pageErrorTitle')}
              </h1>
              <p className="text-muted-foreground">
                {routeName
                  ? t('errors.pageLoadProblemNamed', { page: routeName })
                  : t('errors.pageLoadProblem')}
              </p>
            </div>

            {/* The raw error is for developers; production users get the
                message above and the details go to the log. */}
            {process.env.NODE_ENV === 'development' && error && (
              <div className="mb-6 p-4 bg-destructive/5 rounded-lg border border-destructive/20">
                <h3 className="text-sm font-semibold text-destructive mb-2">
                  {t('errors.errorDetails')}
                </h3>
                <p className="text-sm font-mono text-destructive/80 break-all">
                  {error.toString()}
                </p>
              </div>
            )}

            {process.env.NODE_ENV === 'development' && errorInfo && (
              <details className="mb-6 p-4 bg-muted rounded-lg">
                <summary className="text-sm font-medium cursor-pointer hover:text-foreground">
                  {t('errors.componentStackTrace')}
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
                {t('errors.tryAgain')}
              </button>
              <button
                onClick={this.handleGoHome}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors font-medium"
              >
                <Home className="w-4 h-4" />
                {t('errors.goHome')}
              </button>
            </div>

            <div className="mt-6 text-center">
              <button
                onClick={() => window.location.reload()}
                className="text-sm text-muted-foreground hover:text-foreground underline"
              >
                {t('errors.reloadApplication')}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return children;
  }
}

export const RouteErrorBoundary: React.FC<RouteErrorBoundaryProps> = (
  props
) => {
  const { key } = useLocation();
  const { t } = useTranslation();
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const navigateHome = useCallback(
    () => navigateClassic(HOME_PATH),
    [navigateClassic]
  );

  return (
    <RouteErrorBoundaryInner
      {...props}
      resetKey={key}
      navigateHome={navigateHome}
      t={t}
    />
  );
};

export default RouteErrorBoundary;
