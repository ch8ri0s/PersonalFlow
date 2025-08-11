import React from 'react';

interface GraphControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onCenterNode?: () => void;
  onToggleLabels?: () => void;
  showLabels: boolean;
  hasCenterNode: boolean;
}

export const GraphControls: React.FC<GraphControlsProps> = ({
  onZoomIn,
  onZoomOut,
  onReset,
  onCenterNode,
  onToggleLabels,
  showLabels,
  hasCenterNode,
}) => {
  return (
    <div className="absolute top-3 right-3 z-10 flex items-center gap-1 select-none">
      <button
        type="button"
        aria-label="Zoom in"
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
        onClick={onZoomIn}
        title="Zoom in"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          <line x1="11" y1="8" x2="11" y2="14"></line>
          <line x1="8" y1="11" x2="14" y2="11"></line>
        </svg>
      </button>

      <button
        type="button"
        aria-label="Zoom out"
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
        onClick={onZoomOut}
        title="Zoom out"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          <line x1="8" y1="11" x2="14" y2="11"></line>
        </svg>
      </button>

      {hasCenterNode && onCenterNode && (
        <button
          type="button"
          aria-label="Center graph"
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
          onClick={onCenterNode}
          title="Center graph"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="12" r="3"></circle>
          </svg>
        </button>
      )}

      {onToggleLabels && (
        <button
          type="button"
          aria-label={showLabels ? 'Hide labels' : 'Show labels'}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
          onClick={onToggleLabels}
          title={showLabels ? 'Hide labels' : 'Show labels'}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
            {showLabels ? (
              <line x1="9" y1="9" x2="15" y2="15"></line>
            ) : null}
            <line x1="9" y1="15" x2="15" y2="9"></line>
          </svg>
        </button>
      )}

      <button
        type="button"
        aria-label="Reset view"
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-gray-600 dark:text-gray-300 hover:bg-brand-50 dark:hover:bg-brand-900/30"
        onClick={onReset}
        title="Reset view"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
        </svg>
      </button>
    </div>
  );
};