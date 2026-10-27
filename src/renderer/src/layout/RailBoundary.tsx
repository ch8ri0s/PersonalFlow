// SPDX-License-Identifier: EUPL-1.2
/**
 * RailBoundary — the rail content for the view mode, inside Suspense and an
 * error boundary (Story 86.7, AD-110).
 *
 * - It renders the view mode's `railRegistry` entry: the Classic rail, or the
 *   Graph rail through `React.lazy`.
 * - While the lazy Graph rail loads, an empty placeholder fills the sidebar
 *   frame, which alone sets the width (Story 87.3, AD-114).
 * - A rail that throws (or whose chunk fails to load) shows
 *   `shell.railLoadError` with Retry, which remounts the rail content — with
 *   a fresh `React.lazy`, since a lazy component keeps a rejected import — so
 *   it recovers once the cause is gone; in Graph mode it adds Back to Classic
 *   (`navigateClassic()`). Collapsed, only the named icon buttons show. The
 *   rest of the chrome stays usable.
 * - The error clears when the view mode changes, so the other mode's rail
 *   gets its own chance.
 *
 * The sidebar frame renders this inside its `<nav>`, so the fallback replaces
 * only the rail content: the brand mark and footer stay (Story 87.3).
 */
import React, { Suspense, lazy, useCallback, useState } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import {
  useUIStore,
  selectNavRailState,
  selectViewMode,
} from '../stores/uiStore';
import type { NavRailState } from '../stores/uiStore';
import { ResetErrorBoundary } from './ResetErrorBoundary';
import { railRegistry } from './railRegistry';
import type { RailRegistry } from './railRegistry';

/** Fills the sidebar frame; only the frame sets a width or a background. */
const FILL_CLASS = 'w-full h-full';

/** Empty, filling the frame, while lazy rail content loads. */
const RailLoading: React.FC = () => (
  <div
    aria-hidden="true"
    className={FILL_CLASS}
    data-testid="shell-rail-loading"
  />
);

const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-shell-lg text-shell-status-row text-shell-nav-fg-muted hover:text-shell-nav-fg hover:bg-shell-nav-hover-bg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shell-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-shell-sidebar-bg';

interface RailErrorFallbackProps {
  /** The sidebar state, shown verbatim as `data-state`. */
  navRailState: NavRailState;
  /** Graph mode: also offer Back to Classic. */
  isGraph: boolean;
  onRetry: () => void;
  onBackToClassic: () => void;
}

const RailErrorFallback: React.FC<RailErrorFallbackProps> = ({
  navRailState,
  isGraph,
  onRetry,
  onBackToClassic,
}) => {
  const { t } = useTranslation();
  const collapsed = navRailState === 'rail';
  const message = t('shell.railLoadError');
  const retryLabel = t('shell.railRetry');
  const backLabel = t('graph.backToClassic');
  // Collapsed, the buttons are icon-only, named by their label.
  const iconOnlyLabel = (label: string) => (collapsed ? label : undefined);
  const sizeClass = collapsed
    ? 'h-shell-nav-item-height w-shell-rail-item'
    : 'h-shell-nav-item-height w-full px-3';

  return (
    <div
      role="alert"
      className={`${FILL_CLASS} flex flex-col items-center gap-2 pt-2 text-center`}
      data-testid="shell-rail-error"
      data-state={navRailState}
    >
      {collapsed ? (
        <span className="sr-only">{message}</span>
      ) : (
        <p className="text-shell-status-row text-shell-nav-fg-muted">
          {message}
        </p>
      )}
      <button
        type="button"
        onClick={onRetry}
        aria-label={iconOnlyLabel(retryLabel)}
        className={`${buttonClass} ${sizeClass}`}
        data-testid="shell-rail-retry"
      >
        <RotateCcw size={16} aria-hidden="true" />
        {!collapsed && <span>{retryLabel}</span>}
      </button>
      {isGraph && (
        <button
          type="button"
          onClick={onBackToClassic}
          aria-label={iconOnlyLabel(backLabel)}
          className={`${buttonClass} ${sizeClass}`}
          data-testid="shell-rail-back-to-classic"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {!collapsed && <span>{backLabel}</span>}
        </button>
      )}
    </div>
  );
};

interface RailBoundaryProps {
  /** The rails to render; `railRegistry` in the app, a stand-in in tests. */
  registry?: RailRegistry;
}

export const RailBoundary: React.FC<RailBoundaryProps> = ({
  registry = railRegistry,
}) => {
  const viewMode = useUIStore(selectViewMode);
  const navRailState = useUIStore(selectNavRailState);
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  // Each Retry is a new reset key, so the boundary clears and the rail content
  // mounts afresh, and a new lazy Graph rail, so a failed import is retried.
  const [attempt, setAttempt] = useState(0);
  const [GraphRail, setGraphRail] = useState(() => lazy(registry.graph));
  const retry = useCallback(() => {
    setGraphRail(() => lazy(registry.graph));
    setAttempt((count) => count + 1);
  }, [registry]);
  const Rail = viewMode === 'graph' ? GraphRail : registry.classic;
  // No path: stay on the Classic route the URL holds.
  const backToClassic = useCallback(() => navigateClassic(), [navigateClassic]);

  return (
    // A Retry or a view-mode change clears an error.
    <ResetErrorBoundary
      resetKey={`${viewMode}:${attempt}`}
      logMessage="Shell rail error"
      fallback={
        <RailErrorFallback
          navRailState={navRailState}
          isGraph={viewMode === 'graph'}
          onRetry={retry}
          onBackToClassic={backToClassic}
        />
      }
    >
      <Suspense fallback={<RailLoading />}>
        <Rail />
      </Suspense>
    </ResetErrorBoundary>
  );
};

export default RailBoundary;
