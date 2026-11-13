// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphRail — the Graph-mode rail content: what the `graph` registry entry
 * renders inside the sidebar frame's `<nav>` (Stories 86.7, 87.10; AD-103,
 * AD-110). The frame owns the brand, the pin, the footer (Settings), the
 * width and `data-state`, the same as in Classic mode. The registry reaches
 * this module only through `React.lazy`, which keeps the graph imports out
 * of the startup chunk.
 *
 * - The two graph view modes are a `role="radiogroup"` (`aria-label` =
 *   `graphMode.sidebar.viewModeGroup`) of `role="radio"` rows, styled as nav
 *   rows: one 40 × 36px icon row on the rail, the label beside it when the
 *   sidebar is expanded; the checked row has the `nav-item-active` treatment.
 *   They read `selectGraphMode` and write `setGraphViewMode` (store actions
 *   only — no router).
 * - The group is one Tab stop: roving tabindex on the checked radio. ↑ / ↓
 *   select the previous / next radio (no wrap), Home / End the first / last;
 *   selection follows focus. The handled keys are `preventDefault()`-ed so the
 *   frame's roving handler leaves them alone; Tab leaves the group natively.
 * - Nothing here carries `data-rail-item` or `aria-current`; there is no
 *   Network item, no Classic group and no Duplicates dot.
 * - Each radio's description is `sr-only` text referenced by
 *   `aria-describedby`; an inverted shell tooltip to the right of the row
 *   repeats it on hover / focus, only while the sidebar is `pinned` or
 *   `hover-expanded`. No `title=`.
 * - Labels visible: the Network statistics as two `status-track` tiles,
 *   numerals `nav-fg` in light and `accent-orange` in dark.
 * - Test ids: `graph-sidebar-viewmode-<mode>` on the radios in every state,
 *   `graph-sidebar-stat-nodes` / `-links` on the tiles; the legacy
 *   `graph-sidebar-collapsed` / `-expanded` id matching the state is a hidden
 *   inert first child (one release).
 */
import React, { useCallback, useId, useRef, useState } from 'react';
import { Network, Tag } from 'lucide-react';
import { useTranslation } from '../hooks';
import {
  useUIStore,
  selectGraphMode,
  selectNavRailState,
} from '../stores/uiStore';
import type { GraphStats } from '../stores/uiStore';
import type { GraphNodeMode } from '../hooks/domain/useExpandCollapseGraph.positionCache';
import {
  LABEL_CLASS,
  NAV_ROW_ACTIVE_CLASS,
  NAV_ROW_CLASS,
  NAV_ROW_REST_CLASS,
  NavActiveBar,
  NavRowIcon,
  legacyStateWord,
} from '../components/sidebar/RailNavItem';
import {
  SHELL_TOOLTIP_OFFSET,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '../ui';

interface ViewModeOption {
  mode: GraphNodeMode;
  icon: typeof Network;
  labelKey: string;
  descriptionKey: string;
}

const VIEW_MODES: readonly ViewModeOption[] = [
  {
    mode: 'workRelationships',
    icon: Network,
    labelKey: 'sidebar.workRelationships',
    descriptionKey: 'sidebar.workRelationshipsDesc',
  },
  {
    mode: 'tagLinked',
    icon: Tag,
    labelKey: 'sidebar.tagLinked',
    descriptionKey: 'sidebar.tagLinkedDesc',
  },
];

const MODES = VIEW_MODES.map((option) => option.mode);

/** The view mode a radio key selects from `current`, or `null` for others. */
export function graphViewModeForKey(
  key: string,
  current: GraphNodeMode
): GraphNodeMode | null {
  const index = Math.max(MODES.indexOf(current), 0);
  switch (key) {
    case 'ArrowDown':
      return MODES[Math.min(index + 1, MODES.length - 1)];
    case 'ArrowUp':
      return MODES[Math.max(index - 1, 0)];
    case 'Home':
      return MODES[0];
    case 'End':
      return MODES.at(-1) ?? null;
    default:
      return null;
  }
}

/** A section label shown only while labels are (EXPERIENCE nav-section). */
const SECTION_LABEL_CLASS =
  'block h-4 px-3 font-shell text-shell-nav-section uppercase text-shell-nav-fg-muted group-data-[state=rail]/sidebar:invisible';

interface ViewModeRadioProps {
  option: ViewModeOption;
  checked: boolean;
  /** Labels show (`pinned` / `hover-expanded`): the tooltip may open. */
  tooltipAllowed: boolean;
  onSelect: (mode: GraphNodeMode) => void;
  /** The group's roving key handler, on each radio (the group is not focusable). */
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  radioRef: (node: HTMLButtonElement | null) => void;
}

const ViewModeRadio: React.FC<ViewModeRadioProps> = ({
  option,
  checked,
  tooltipAllowed,
  onSelect,
  onKeyDown,
  radioRef,
}) => {
  const { tGraphMode } = useTranslation();
  const descriptionId = useId();
  // Controlled, so the rail never shows it and the trigger never remounts.
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const { mode, icon: Icon } = option;
  const label = tGraphMode(option.labelKey);
  const description = tGraphMode(option.descriptionKey);

  return (
    <>
      <Tooltip
        open={tooltipAllowed && tooltipOpen}
        onOpenChange={setTooltipOpen}
      >
        <TooltipTrigger asChild>
          <button
            ref={radioRef}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={label}
            aria-describedby={descriptionId}
            tabIndex={checked ? 0 : -1}
            onClick={() => onSelect(mode)}
            onKeyDown={onKeyDown}
            data-testid={`graph-sidebar-viewmode-${mode}`}
            data-graph-view-mode={mode}
            className={`${NAV_ROW_CLASS} ${
              checked ? NAV_ROW_ACTIVE_CLASS : NAV_ROW_REST_CLASS
            }`}
          >
            {checked && <NavActiveBar />}
            <NavRowIcon isActive={checked}>
              <Icon size={16} />
            </NavRowIcon>
            <span
              className={`${LABEL_CLASS} ${
                checked ? 'text-shell-nav-label-active font-bold' : ''
              }`}
            >
              {label}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent
          variant="inverted"
          ariaHidden
          side="right"
          sideOffset={SHELL_TOOLTIP_OFFSET}
          data-testid={`graph-sidebar-viewmode-${mode}-tooltip`}
        >
          {description}
        </TooltipContent>
      </Tooltip>
      <span id={descriptionId} className="sr-only">
        {description}
      </span>
    </>
  );
};

const ViewModeGroup: React.FC<{
  graphViewMode: GraphNodeMode;
  tooltipAllowed: boolean;
}> = ({ graphViewMode, tooltipAllowed }) => {
  const { tGraphMode } = useTranslation();
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const radioRefs = useRef(new Map<GraphNodeMode, HTMLButtonElement>());

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
        return;
      }
      const focused = (event.target as HTMLElement).closest<HTMLElement>(
        '[data-graph-view-mode]'
      );
      const from =
        (focused?.dataset.graphViewMode as GraphNodeMode | undefined) ??
        graphViewMode;
      const next = graphViewModeForKey(event.key, from);
      if (next === null) return;
      // Prevented, so the frame's rail handler and the page never act on it.
      event.preventDefault();
      if (next !== graphViewMode) setGraphViewMode(next);
      radioRefs.current.get(next)?.focus();
    },
    [graphViewMode, setGraphViewMode]
  );

  return (
    <div className="flex flex-col">
      <span aria-hidden="true" className={SECTION_LABEL_CLASS}>
        {tGraphMode('sidebar.viewMode')}
      </span>
      <div
        role="radiogroup"
        aria-label={tGraphMode('sidebar.viewModeGroup')}
        data-testid="graph-sidebar-viewmode-group"
        // The sidebar frame's pin focus fallback finds the checked radio here.
        data-graph-view-modes=""
        className="flex flex-col gap-shell-nav-item-gap"
      >
        {VIEW_MODES.map((option) => (
          <ViewModeRadio
            key={option.mode}
            option={option}
            checked={graphViewMode === option.mode}
            tooltipAllowed={tooltipAllowed}
            onSelect={setGraphViewMode}
            onKeyDown={handleKeyDown}
            radioRef={(node) => {
              if (node) radioRefs.current.set(option.mode, node);
              else radioRefs.current.delete(option.mode);
            }}
          />
        ))}
      </div>
    </div>
  );
};

const StatTile: React.FC<{ value: number; label: string; testId: string }> = ({
  value,
  label,
  testId,
}) => (
  <div
    className="rounded-shell-lg bg-shell-status-track px-3 py-2 text-center"
    data-testid={testId}
  >
    <div
      data-testid={`${testId}-value`}
      className="font-shell text-xl font-bold text-shell-nav-fg dark:text-shell-accent-orange"
    >
      {value}
    </div>
    <div className="font-shell text-shell-nav-section uppercase text-shell-nav-fg-muted">
      {label}
    </div>
  </div>
);

/** The Network statistics: labels visible only (hidden on the rail). */
const NetworkStats: React.FC<{ graphStats: GraphStats }> = ({ graphStats }) => {
  const { tGraphMode } = useTranslation();
  const labelId = useId();
  return (
    <fieldset
      aria-labelledby={labelId}
      data-testid="graph-sidebar-stats"
      className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0 pt-shell-section-gap group-data-[state=rail]/sidebar:hidden"
    >
      <span id={labelId} className={SECTION_LABEL_CLASS}>
        {tGraphMode('sidebar.networkStats')}
      </span>
      <div className="grid grid-cols-2 gap-2">
        <StatTile
          value={graphStats.nodeCount}
          label={tGraphMode('sidebar.nodes')}
          testId="graph-sidebar-stat-nodes"
        />
        <StatTile
          value={graphStats.edgeCount}
          label={tGraphMode('sidebar.links')}
          testId="graph-sidebar-stat-links"
        />
      </div>
    </fieldset>
  );
};

export const GraphRail: React.FC = () => {
  const navRailState = useUIStore(selectNavRailState);
  const { graphStats, graphViewMode } = useUIStore(selectGraphMode);

  return (
    <div className="flex flex-col" data-testid="graph-rail">
      {/* legacy test id — remove in Epic 88 */}
      <span
        hidden
        inert
        data-testid={`graph-sidebar-${legacyStateWord(navRailState)}`}
      />
      <ViewModeGroup
        graphViewMode={graphViewMode}
        tooltipAllowed={navRailState !== 'rail'}
      />
      <NetworkStats graphStats={graphStats} />
    </div>
  );
};

export default GraphRail;
