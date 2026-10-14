// SPDX-License-Identifier: EUPL-1.2
/**
 * SlotBoundary — Suspense plus an error boundary around the shell's content
 * slot (Story 86.3, AD-110).
 *
 * - A lazy page still loading shows a spinner that fills the slot; the chrome
 *   around it stays visible.
 * - A render error the per-route `RouteErrorBoundary` did not catch shows a
 *   fallback inside `<main>` with Go home, so the user can always navigate
 *   away. Go home goes through the router, never `window.location.href`.
 * - The error clears on every navigation (a new `location.key`), including a
 *   re-click of the current page or a search-only change. A page that did not
 *   fail is never remounted: the boundary has no `key`, it only resets its
 *   own state.
 */
import React, { Component, Suspense, useCallback } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Home } from 'lucide-react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { logger } from '../utils/logger';
import { getSafeErrorContext } from '../../../utils/security';

const HOME_PATH = '/';

/** Spinner filling the slot while a lazy page loads. */
export const SlotLoading: React.FC = () => (
  <div
    className="flex h-full items-center justify-center"
    data-testid="shell-slot-loading"
  >
    <LoadingSpinner size="md" centered={false} />
  </div>
);

interface SlotErrorFallbackProps {
  onGoHome: () => void;
}

const SlotErrorFallback: React.FC<SlotErrorFallbackProps> = ({ onGoHome }) => {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center"
      data-testid="shell-slot-error"
    >
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h2 className="text-lg font-semibold text-foreground">
        {t('errors.somethingWentWrong')}
      </h2>
      <p className="text-sm text-muted-foreground">
        {t('errors.pageNotFound')}
      </p>
      <button
        type="button"
        onClick={onGoHome}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors font-medium"
        data-testid="shell-slot-go-home"
      >
        <Home className="h-4 w-4" aria-hidden="true" />
        {t('notFound.goHome')}
      </button>
    </div>
  );
};

interface SlotErrorBoundaryProps {
  children: ReactNode;
  /** The current `location.key`; a change (any navigation) clears an error. */
  resetKey: string;
  /** Router navigation to `/`. */
  navigateHome: () => void;
}

interface SlotErrorBoundaryState {
  /** Tracked apart from the error value: `throw null` still counts. */
  hasError: boolean;
  /** The `resetKey` the current state belongs to. */
  resetKey: string;
}

class SlotErrorBoundary extends Component<
  SlotErrorBoundaryProps,
  SlotErrorBoundaryState
> {
  state: SlotErrorBoundaryState = {
    hasError: false,
    resetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(): Partial<SlotErrorBoundaryState> {
    return { hasError: true };
  }

  /**
   * A navigation clears the error before the next page renders, so an error
   * thrown by that page is kept (no second render to clear it).
   */
  static getDerivedStateFromProps(
    props: SlotErrorBoundaryProps,
    state: SlotErrorBoundaryState
  ): Partial<SlotErrorBoundaryState> | null {
    if (props.resetKey === state.resetKey) return null;
    return { hasError: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
    logger.error(
      'Shell slot error',
      getSafeErrorContext(error as Error, {
        componentStack: errorInfo.componentStack ?? undefined,
      })
    );
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return <SlotErrorFallback onGoHome={this.props.navigateHome} />;
    }
    return this.props.children;
  }
}

interface SlotBoundaryProps {
  children: ReactNode;
}

export const SlotBoundary: React.FC<SlotBoundaryProps> = ({ children }) => {
  const { key } = useLocation();
  const navigate = useNavigate();
  const navigateHome = useCallback(() => navigate(HOME_PATH), [navigate]);

  return (
    <SlotErrorBoundary resetKey={key} navigateHome={navigateHome}>
      <Suspense fallback={<SlotLoading />}>{children}</Suspense>
    </SlotErrorBoundary>
  );
};

export default SlotBoundary;
