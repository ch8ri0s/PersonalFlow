// SPDX-License-Identifier: EUPL-1.2
/**
 * ViewModeToggle — the top bar's Classic / Graph segmented control, a
 * WAI-ARIA radiogroup (Story 87.9; DESIGN › view-mode-toggle).
 *
 * - `role="radiogroup"` of two `role="radio"` segments with `aria-checked`.
 * - Roving tabindex: the checked segment is `tabIndex=0`, the other `-1`, so
 *   the group is one Tab stop.
 * - Keys: ←/↑ and →/↓ move to the previous / next segment (wrapping) and
 *   select it; Home / End select the first / last. The move starts from the
 *   focused segment, not from `viewMode`, which can lag behind a request
 *   (`navigateClassic` defers leaving Graph mode); focus moves to the target
 *   once that mode commits. A handled key is `preventDefault()`-ed, so the
 *   rail's roving handler (Story 87.4), which ignores prevented events, never
 *   acts on it; an auto-repeat keydown is prevented but selects nothing, and
 *   keys held with Ctrl / Meta / Alt / Shift, and other keys, are ignored.
 * - Focus-visible is the global 2px outline with a 2px offset (`:focus-visible`
 *   in `globals.css`), which forced-colors mode keeps.
 * - The checked segment reads `toggle-label-on` (600) in `nav-fg`, the other
 *   `toggle-label` (500) in `nav-fg-muted` — weight is the non-colour cue;
 *   the thumb slides 200ms and jumps under reduced motion.
 */

import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { List, Network } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';
import type { ViewMode } from '../../stores/uiStore';

interface ViewModeToggleProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

const MODES: readonly ViewMode[] = ['classic', 'graph'];

const SEGMENT_BASE =
  'relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-shell-md font-shell transition-colors duration-200 motion-reduce:transition-none';

export const segmentClass = (checked: boolean): string =>
  cn(
    SEGMENT_BASE,
    checked
      ? 'text-shell-toggle-label-on text-shell-nav-fg'
      : 'text-shell-toggle-label text-shell-nav-fg-muted hover:text-shell-nav-fg'
  );

/** The mode a roving key selects from `current`, or `null` for other keys. */
export function modeForKey(key: string, current: ViewMode): ViewMode | null {
  const index = MODES.indexOf(current);
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return MODES[(index + 1) % MODES.length];
    case 'ArrowLeft':
    case 'ArrowUp':
      return MODES[(index - 1 + MODES.length) % MODES.length];
    case 'Home':
      return MODES[0];
    case 'End':
      return MODES.at(-1) ?? null;
    default:
      return null;
  }
}

const SEGMENT_ICON: Record<ViewMode, typeof List> = {
  classic: List,
  graph: Network,
};

const SEGMENT_LABEL: Record<
  ViewMode,
  { label: 'classic' | 'graph'; name: 'switchToClassic' | 'switchToGraph' }
> = {
  classic: { label: 'classic', name: 'switchToClassic' },
  graph: { label: 'graph', name: 'switchToGraph' },
};

export const ViewModeToggle: React.FC<ViewModeToggleProps> = ({
  viewMode,
  onViewModeChange,
}) => {
  const { tViewMode } = useTranslation();
  const segmentRefs = useRef<Partial<Record<ViewMode, HTMLButtonElement>>>({});

  // The segment a key selected, focused once its mode commits.
  const pendingFocus = useRef<ViewMode | null>(null);

  useLayoutEffect(() => {
    if (pendingFocus.current === viewMode) {
      pendingFocus.current = null;
      segmentRefs.current[viewMode]?.focus();
    }
  }, [viewMode]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      const focused = (event.target as HTMLElement).closest<HTMLElement>(
        '[data-view-mode]'
      );
      const from =
        (focused?.dataset.viewMode as ViewMode | undefined) ?? viewMode;
      const next = modeForKey(event.key, from);
      if (next === null) return;
      event.preventDefault();
      // A held arrow auto-repeats: select once, on the first keydown.
      if (event.repeat) return;
      if (next === viewMode) {
        pendingFocus.current = null;
        segmentRefs.current[next]?.focus();
      } else {
        pendingFocus.current = next;
      }
      if (next !== from) onViewModeChange(next);
    },
    [viewMode, onViewModeChange]
  );

  return (
    <div
      role="radiogroup"
      aria-label={tViewMode('toggleLabel')}
      className="relative flex shrink-0 items-center bg-shell-toggle-track rounded-shell-lg p-0.5"
      data-testid="view-mode-toggle"
    >
      {/* Sliding highlight */}
      <div
        className="absolute h-[calc(100%-4px)] w-[calc(50%-2px)] bg-shell-toggle-thumb rounded-shell-md shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{
          transform:
            viewMode === 'graph' ? 'translateX(100%)' : 'translateX(0)',
        }}
        aria-hidden="true"
        data-testid="view-mode-thumb"
      />

      {MODES.map((mode) => {
        const checked = viewMode === mode;
        const Icon = SEGMENT_ICON[mode];
        const { label, name } = SEGMENT_LABEL[mode];
        return (
          <button
            key={mode}
            ref={(node) => {
              if (node) segmentRefs.current[mode] = node;
              else delete segmentRefs.current[mode];
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={tViewMode(name)}
            tabIndex={checked ? 0 : -1}
            onClick={() => onViewModeChange(mode)}
            // The roving keys live on the radios: the group is not focusable.
            onKeyDown={handleKeyDown}
            className={segmentClass(checked)}
            data-testid={`view-mode-${mode}`}
            data-view-mode={mode}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{tViewMode(label)}</span>
          </button>
        );
      })}
    </div>
  );
};
