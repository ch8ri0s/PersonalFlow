// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeToggle — the two-option segmented control that picks the graph's
 * node mode (Story 61.2).
 *
 * Modelled on `Toolbar/ViewModeToggle` (pill segmented control) but exposed as
 * a pair of `aria-pressed` toggle buttons rather than a radiogroup, per the
 * epic's accessibility requirement. Keyboard contract:
 *
 * - Tab reaches the active option (roving tabindex);
 * - Enter / Space activate (native `<button>` behaviour);
 * - Left / Right move focus between the two options, carrying the tab stop
 *   with them — a toolbar's single tab stop must follow focus, or tabbing away
 *   and back drops the user somewhere they never were.
 *
 * It is mounted by `GraphControls`, which is rendered by `KnowledgeGraphView` —
 * and that is what both shells render, so the Network page and the full-screen
 * graph-mode shell get the same toggle from one place.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';

interface GraphModeToggleProps {
  mode: GraphNodeMode;
  onModeChange: (mode: GraphNodeMode) => void;
}

const MODE_OPTIONS: ReadonlyArray<{
  mode: GraphNodeMode;
  labelKey: string;
  testId: string;
}> = [
  {
    mode: 'workRelationships',
    labelKey: 'controls.mode.companies',
    testId: 'graph-mode-toggle-companies',
  },
  {
    mode: 'tagLinked',
    labelKey: 'controls.mode.tags',
    testId: 'graph-mode-toggle-tags',
  },
];

export const GraphModeToggle: React.FC<GraphModeToggleProps> = ({
  mode,
  onModeChange,
}) => {
  const { tGraphMode } = useTranslation();
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  /** Index the arrow keys last moved to, or `null` to follow the active mode.
   * Without this the sole tab stop stays pinned to the active option, so a user
   * who arrows to the other option and tabs away cannot Shift+Tab back to it. */
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  // Any mode change (this toggle, the legacy sidebar, the contact-table chip)
  // makes the newly active option the natural tab stop again.
  useEffect(() => setFocusedIndex(null), [mode]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const nextIndex =
        (index + delta + MODE_OPTIONS.length) % MODE_OPTIONS.length;
      setFocusedIndex(nextIndex);
      buttonRefs.current[nextIndex]?.focus();
    },
    []
  );

  const activeIndex = MODE_OPTIONS.findIndex((option) => option.mode === mode);
  const tabStopIndex = focusedIndex ?? (activeIndex === -1 ? 0 : activeIndex);

  return (
    // `toolbar`, not `group`: the buttons use a roving tabindex (only the
    // active one is in the Tab order, arrows move between them). WAI-ARIA
    // defines that pattern for composite widgets — a plain `group` gives
    // assistive tech no signal that arrow keys navigate here, leaving the
    // inactive option effectively undiscoverable by keyboard.
    <div
      role="toolbar"
      aria-orientation="horizontal"
      aria-label={tGraphMode('controls.mode.label')}
      className="mr-1 flex items-center rounded-[var(--radius-sm)] bg-muted p-0.5"
      data-testid="graph-mode-toggle"
    >
      {MODE_OPTIONS.map((option, index) => {
        const isActive = option.mode === mode;
        return (
          <button
            key={option.mode}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            aria-pressed={isActive}
            tabIndex={index === tabStopIndex ? 0 : -1}
            className={cn(
              'h-8 px-3 text-xs font-medium rounded-[var(--radius-sm)] u-focus-ring transition-colors',
              isActive
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
            onClick={() => onModeChange(option.mode)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            data-testid={option.testId}
          >
            {tGraphMode(option.labelKey)}
          </button>
        );
      })}
    </div>
  );
};
