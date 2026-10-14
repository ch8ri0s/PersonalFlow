// SPDX-License-Identifier: EUPL-1.2
/**
 * SlotBoundary — Suspense plus an error boundary around the shell's content
 * slot (Stories 86.3, 86.7; AD-110).
 *
 * - Lazy content still loading (a page, or the graph canvas) shows a spinner
 *   that fills the slot; the chrome around it stays visible.
 * - A render error nothing below caught (the per-route `RouteErrorBoundary`,
 *   the graph load boundary) shows a fallback inside `<main>` with Go home,
 *   so the user can always navigate away; in Graph mode it adds Back to
 *   Classic. Both go through `navigateClassic` — Go home to `/`, Back to
 *   Classic to the route the URL holds — never `window.location.href`.
 * - The error clears on every navigation (a new `location.key`), including a
 *   re-click of the current page or a search-only change, and on a view-mode
 *   change. Content that did not fail is never remounted: the boundary has no
 *   `key`, it only resets its own state.
 */
import React, { Suspense, useCallback } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowLeft, Home } from 'lucide-react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useUIStore, selectViewMode } from '../stores/uiStore';
import { ResetErrorBoundary } from './ResetErrorBoundary';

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

const actionClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors font-medium';

interface SlotErrorFallbackProps {
  onGoHome: () => void;
  /** Leaves Graph mode for the route the URL holds. */
  onBackToClassic: () => void;
  /**
   * Graph mode: the message names the graph (no page is mounted) and Back to
   * Classic is offered.
   */
  isGraph: boolean;
}

const SlotErrorFallback: React.FC<SlotErrorFallbackProps> = ({
  onGoHome,
  onBackToClassic,
  isGraph,
}) => {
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
        {t(isGraph ? 'graph.loadError' : 'errors.pageNotFound')}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onGoHome}
          className={actionClass}
          data-testid="shell-slot-go-home"
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          {t('notFound.goHome')}
        </button>
        {isGraph && (
          <button
            type="button"
            onClick={onBackToClassic}
            className={actionClass}
            data-testid="shell-slot-back-to-classic"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('graph.backToClassic')}
          </button>
        )}
      </div>
    </div>
  );
};

interface SlotBoundaryProps {
  children: ReactNode;
}

export const SlotBoundary: React.FC<SlotBoundaryProps> = ({ children }) => {
  const { key } = useLocation();
  const viewMode = useUIStore(selectViewMode);
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const goHome = useCallback(
    () => navigateClassic(HOME_PATH),
    [navigateClassic]
  );
  // No path: stay on the Classic route the URL holds.
  const backToClassic = useCallback(() => navigateClassic(), [navigateClassic]);

  return (
    // A mode switch or any navigation (a new `location.key`) clears an error.
    <ResetErrorBoundary
      resetKey={`${viewMode}:${key}`}
      logMessage="Shell slot error"
      fallback={
        <SlotErrorFallback
          onGoHome={goHome}
          onBackToClassic={backToClassic}
          isGraph={viewMode === 'graph'}
        />
      }
    >
      <Suspense fallback={<SlotLoading />}>{children}</Suspense>
    </ResetErrorBoundary>
  );
};

export default SlotBoundary;
