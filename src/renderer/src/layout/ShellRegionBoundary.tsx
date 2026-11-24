// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellRegionBoundary — an error boundary around one shell region: the top
 * bar, the side panels or the overlays (DW-233).
 *
 * - A crash in the region, or a failed lazy chunk inside it, stays in the
 *   region: the rail, the content slot and the other regions keep working,
 *   and the root boundary in `App.tsx` never sees it.
 * - `fallback="message"` (the default) shows `shell.regionFailed` with a
 *   Retry button in the region's slot. `fallback="none"` renders nothing, for
 *   the overlays, which have no slot of their own.
 * - Retry bumps an attempt counter; a pathname change resets it. Either one
 *   is a new `resetKey`, so the boundary clears and the region mounts again.
 *   The top bar and side panels import their components eagerly, so a
 *   remount retries them fully. `ShellOverlays` keeps module-level lazies
 *   (see its header), so a failed overlay chunk recovers only on reload.
 *
 * Built on the shell's `ResetErrorBoundary`, which logs the caught error
 * through the safe-context helper.
 */
import React, { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import { isMac } from '../utils/platform';
import {
  noDragStyle,
  topBarDragStyle,
} from '../components/TopBar/topBarStyles';
import { ResetErrorBoundary } from './ResetErrorBoundary';

export type ShellRegion = 'top-bar' | 'side-panels' | 'overlays';

interface ShellRegionFallbackProps {
  region: ShellRegion;
  className?: string;
  onRetry: () => void;
}

const ShellRegionFallback: React.FC<ShellRegionFallbackProps> = ({
  region,
  className = '',
  onRetry,
}) => {
  const { t } = useTranslation();
  // The top-bar fallback keeps the bar's window chrome (`TopBar`): its
  // height, the macOS drag region and the traffic-light clearance, so the
  // window stays draggable and the text clears the window controls.
  const isTopBar = region === 'top-bar';
  const clearTrafficLights = isTopBar && isMac();
  const padding = clearTrafficLights
    ? 'pl-shell-traffic-light-clearance pr-3'
    : 'px-3';
  const height = isTopBar ? 'h-shell-topbar-height shrink-0' : 'py-2';
  return (
    <div
      role="alert"
      className={`flex items-center gap-3 text-sm text-muted-foreground ${padding} ${height} ${className}`}
      style={isTopBar ? topBarDragStyle() : undefined}
      data-drag-region={clearTrafficLights ? '' : undefined}
      data-testid={`shell-region-error-${region}`}
    >
      <p>{t('shell.regionFailed')}</p>
      <button
        type="button"
        onClick={onRetry}
        style={isTopBar ? noDragStyle() : undefined}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid={`shell-region-retry-${region}`}
      >
        <RotateCcw size={14} aria-hidden="true" />
        <span>{t('errors.tryAgain')}</span>
      </button>
    </div>
  );
};

interface ShellRegionBoundaryProps {
  children: ReactNode;
  /** Names the region in the fallback's test ids and the log line. */
  region: ShellRegion;
  /** `none` renders nothing after an error (the overlays). */
  fallback?: 'message' | 'none';
  /** Sizes the fallback to the region's slot. */
  fallbackClassName?: string;
}

export const ShellRegionBoundary: React.FC<ShellRegionBoundaryProps> = ({
  children,
  region,
  fallback = 'message',
  fallbackClassName,
}) => {
  const { pathname } = useLocation();
  // The attempt count belongs to one pathname: a navigation starts it over.
  const [retry, setRetry] = useState({ pathname, attempt: 0 });
  const attempt = retry.pathname === pathname ? retry.attempt : 0;
  const handleRetry = useCallback(() => {
    setRetry({ pathname, attempt: attempt + 1 });
  }, [pathname, attempt]);

  return (
    <ResetErrorBoundary
      resetKey={`${pathname}:${attempt}`}
      logMessage={`Shell ${region} error`}
      fallback={
        fallback === 'none' ? null : (
          <ShellRegionFallback
            region={region}
            className={fallbackClassName}
            onRetry={handleRetry}
          />
        )
      }
    >
      {children}
    </ResetErrorBoundary>
  );
};

export default ShellRegionBoundary;
