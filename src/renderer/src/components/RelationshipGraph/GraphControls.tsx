// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../hooks';
import { GraphModeToggle } from './GraphModeToggle';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';

interface GraphControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onCenterNode?: () => void;
  onToggleLabels?: () => void;
  showLabels: boolean;
  hasCenterNode: boolean;
  onResetToSeed?: () => void;
  visibleNodeCount?: number;
  /** "Show past employment" toggle (Story 61.1, AC6) — default on. */
  onTogglePastEmployment?: () => void;
  showPastEmployment?: boolean;
  /** Segmented Companies|Tags mode toggle (Story 61.2) — rendered when both are given. */
  graphNodeMode?: GraphNodeMode;
  onGraphNodeModeChange?: (mode: GraphNodeMode) => void;
}

export const GraphControls: React.FC<GraphControlsProps> = ({
  onZoomIn,
  onZoomOut,
  onReset,
  onCenterNode,
  onToggleLabels,
  showLabels,
  hasCenterNode,
  onResetToSeed,
  visibleNodeCount,
  onTogglePastEmployment,
  showPastEmployment = true,
  graphNodeMode,
  onGraphNodeModeChange,
}) => {
  const { tAccessibility, tGraphMode } = useTranslation();
  const btn =
    'h-10 w-10 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] u-focus-ring hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]';

  const showResetToSeed =
    onResetToSeed && visibleNodeCount !== undefined && visibleNodeCount > 25;

  return (
    <div className="absolute top-3 right-3 z-10 flex items-center gap-1 select-none">
      {graphNodeMode && onGraphNodeModeChange && (
        <GraphModeToggle
          mode={graphNodeMode}
          onModeChange={onGraphNodeModeChange}
        />
      )}

      <button
        type="button"
        aria-label={tAccessibility('zoomIn')}
        className={btn}
        onClick={onZoomIn}
        title={tAccessibility('zoomIn')}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          <line x1="11" y1="8" x2="11" y2="14"></line>
          <line x1="8" y1="11" x2="14" y2="11"></line>
        </svg>
      </button>

      <button
        type="button"
        aria-label={tAccessibility('zoomOut')}
        className={btn}
        onClick={onZoomOut}
        title={tAccessibility('zoomOut')}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          <line x1="8" y1="11" x2="14" y2="11"></line>
        </svg>
      </button>

      {hasCenterNode && onCenterNode && (
        <button
          type="button"
          aria-label={tAccessibility('centerGraph')}
          className={btn}
          onClick={onCenterNode}
          title={tAccessibility('centerGraph')}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>
      )}

      {onTogglePastEmployment && (
        <button
          type="button"
          aria-label={
            showPastEmployment
              ? tGraphMode('controls.hidePastEmployment')
              : tGraphMode('controls.showPastEmployment')
          }
          aria-pressed={showPastEmployment}
          className={btn}
          onClick={onTogglePastEmployment}
          title={
            showPastEmployment
              ? tGraphMode('controls.hidePastEmployment')
              : tGraphMode('controls.showPastEmployment')
          }
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="9"></circle>
            <polyline points="12 7 12 12 15 14"></polyline>
            {!showPastEmployment && <line x1="4" y1="20" x2="20" y2="4"></line>}
          </svg>
        </button>
      )}

      {onToggleLabels && (
        <button
          type="button"
          aria-label={
            showLabels
              ? tGraphMode('controls.hideLabels')
              : tGraphMode('controls.showLabels')
          }
          className={btn}
          onClick={onToggleLabels}
          title={
            showLabels
              ? tGraphMode('controls.hideLabels')
              : tGraphMode('controls.showLabels')
          }
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            {showLabels ? <line x1="9" y1="9" x2="15" y2="15"></line> : null}
            <line x1="9" y1="15" x2="15" y2="9"></line>
          </svg>
        </button>
      )}

      <button
        type="button"
        aria-label={tAccessibility('resetView')}
        className={btn}
        onClick={onReset}
        title={tAccessibility('resetView')}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
        </svg>
      </button>

      {showResetToSeed && (
        <button
          type="button"
          className="ml-1 h-8 px-3 text-xs rounded-[var(--radius-sm)] bg-muted text-muted-foreground u-focus-ring hover:bg-accent hover:text-accent-foreground transition-colors"
          onClick={onResetToSeed}
          aria-label={tGraphMode('controls.resetToSeed')}
        >
          {tGraphMode('controls.resetToSeed')}
        </button>
      )}
    </div>
  );
};
