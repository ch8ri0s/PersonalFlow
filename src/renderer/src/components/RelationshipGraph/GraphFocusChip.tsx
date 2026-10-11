// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphFocusChip — persistent chip naming the focused node while the
 * focus-driven camera is active (Story 61.3). Disappears when focus clears.
 */
import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../hooks';

interface GraphFocusChipProps {
  /** Display label of the focused node. */
  label: string;
  /** Clear focus (same state transition as Escape / empty-canvas click). */
  onClear: () => void;
}

export const GraphFocusChip: React.FC<GraphFocusChipProps> = ({
  label,
  onClear,
}) => {
  const { tGraphMode } = useTranslation();

  return (
    <div
      data-testid="graph-focus-chip"
      className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border bg-background/95 backdrop-blur-sm px-3 py-1.5 shadow-lg text-sm select-none"
    >
      <span className="font-medium text-foreground">
        {tGraphMode('focus.label', { name: label })}
      </span>
      <span className="text-xs text-muted-foreground">
        {tGraphMode('focus.escHint')}
      </span>
      <button
        type="button"
        onClick={onClear}
        aria-label={tGraphMode('focus.clear')}
        title={tGraphMode('focus.clear')}
        className="inline-flex items-center justify-center rounded-full p-0.5 text-muted-foreground hover:text-foreground u-focus-ring"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};
