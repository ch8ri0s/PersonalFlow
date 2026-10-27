// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Collapsible sidebar for graph mode.
 *
 * Layout mirrors classic sidebar: brand lockup, graph controls,
 * settings pinned at bottom.
 */

import React from 'react';
import { Network, Settings, Tag } from 'lucide-react';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import type { GraphStats, NavRailState } from '../../stores/uiStore';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';
import { useTranslation } from '../../hooks';
import { BrandMark, BrandLockup } from './components';

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Collapsed sidebar showing view mode toggle and expand button */
const CollapsedGraphSidebar: React.FC<{
  navRailState: NavRailState;
  graphViewMode: GraphNodeMode;
  setGraphViewMode: (mode: GraphNodeMode) => void;
  tGraphMode: (key: string) => string;
  tNavigation: (key: string) => string;
  onSettingsClick: () => void;
}> = ({
  navRailState,
  graphViewMode,
  setGraphViewMode,
  tGraphMode,
  tNavigation,
  onSettingsClick,
}) => {
  return (
    <div
      className="w-16 bg-sidebar h-full flex flex-col overflow-hidden rounded-b-2xl"
      data-testid="sidebar"
      data-state={navRailState}
    >
      {/* legacy test id — remove in Epic 88 */}
      <span hidden inert data-testid="graph-sidebar-collapsed" />
      <BrandMark />

      {/* View mode toggle */}
      <div className="flex-1 flex flex-col items-center justify-start gap-2 pt-4">
        <button
          type="button"
          onClick={() => setGraphViewMode('workRelationships')}
          className={`p-3 rounded-lg transition-colors ${
            graphViewMode === 'workRelationships'
              ? 'bg-action-primary/20 text-action-primary'
              : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent'
          }`}
          aria-label={tGraphMode('sidebar.workRelationships')}
          data-testid="graph-sidebar-collapsed-workRelationships"
          title={tGraphMode('sidebar.workRelationships')}
        >
          <Network size={20} />
        </button>
        <button
          type="button"
          onClick={() => setGraphViewMode('tagLinked')}
          className={`p-3 rounded-lg transition-colors ${
            graphViewMode === 'tagLinked'
              ? 'bg-action-primary/20 text-action-primary'
              : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent'
          }`}
          aria-label={tGraphMode('sidebar.tagLinked')}
          data-testid="graph-sidebar-collapsed-tagLinked"
          title={tGraphMode('sidebar.tagLinked')}
        >
          <Tag size={20} />
        </button>
      </div>

      {/* Settings pinned at bottom */}
      <div className="py-1 border-t border-border">
        <button
          type="button"
          onClick={onSettingsClick}
          className="w-full flex items-center justify-center p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
          aria-label={tNavigation('settings')}
        >
          <Settings size={18} />
        </button>
      </div>
    </div>
  );
};

/** View mode selector with selectable cards */
const ViewModeSelector: React.FC<{
  graphViewMode: GraphNodeMode;
  setGraphViewMode: (mode: GraphNodeMode) => void;
  tGraphMode: (key: string) => string;
}> = ({ graphViewMode, setGraphViewMode, tGraphMode }) => (
  <div>
    <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
      {tGraphMode('sidebar.viewMode')}
    </label>
    <div className="space-y-1.5">
      <button
        onClick={() => setGraphViewMode('workRelationships')}
        className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors ${
          graphViewMode === 'workRelationships'
            ? 'border-action-primary bg-action-primary/5'
            : 'border-border hover:border-foreground'
        }`}
        data-testid="graph-sidebar-viewmode-workRelationships"
      >
        <div className="flex items-center gap-2 mb-1">
          <Network size={14} className="text-foreground shrink-0" />
          <span className="text-sm font-medium text-foreground">
            {tGraphMode('sidebar.workRelationships')}
          </span>
        </div>
        <p className="text-xs text-muted-foreground pl-[22px]">
          {tGraphMode('sidebar.workRelationshipsDesc')}
        </p>
      </button>

      <button
        onClick={() => setGraphViewMode('tagLinked')}
        className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors ${
          graphViewMode === 'tagLinked'
            ? 'border-action-primary bg-action-primary/5'
            : 'border-border hover:border-foreground'
        }`}
        data-testid="graph-sidebar-viewmode-tagLinked"
      >
        <div className="flex items-center gap-2 mb-1">
          <Tag size={14} className="text-foreground shrink-0" />
          <span className="text-sm font-medium text-foreground">
            {tGraphMode('sidebar.tagLinked')}
          </span>
        </div>
        <p className="text-xs text-muted-foreground pl-[22px]">
          {tGraphMode('sidebar.tagLinkedDesc')}
        </p>
      </button>
    </div>
  </div>
);

/** Network statistics card showing node and link counts */
const NetworkStatsCard: React.FC<{
  graphStats: GraphStats;
  tGraphMode: (key: string) => string;
}> = ({ graphStats, tGraphMode }) => (
  <div>
    <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
      {tGraphMode('sidebar.networkStats')}
    </label>
    <div className="grid grid-cols-2 gap-2">
      <div
        className="bg-shell-status-track rounded-lg px-3 py-2 text-center"
        data-testid="graph-sidebar-stat-nodes"
      >
        <div className="text-xl font-bold text-shell-nav-fg dark:text-shell-accent-orange">
          {graphStats.nodeCount}
        </div>
        <div className="text-[10px] text-muted-foreground uppercase">
          {tGraphMode('sidebar.nodes')}
        </div>
      </div>
      <div
        className="bg-shell-status-track rounded-lg px-3 py-2 text-center"
        data-testid="graph-sidebar-stat-links"
      >
        <div className="text-xl font-bold text-shell-nav-fg dark:text-shell-accent-orange">
          {graphStats.edgeCount}
        </div>
        <div className="text-[10px] text-muted-foreground uppercase">
          {tGraphMode('sidebar.links')}
        </div>
      </div>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface GraphSidebarProps {
  collapsed: boolean;
  /**
   * The `selectNavRailState` result, exposed verbatim as the root's
   * `data-state` (Story 87.2). Never derived from `collapsed`.
   */
  navRailState: NavRailState;
  onCollapse: () => void;
}

export const GraphSidebar: React.FC<GraphSidebarProps> = ({
  collapsed,
  navRailState,
  onCollapse: _onCollapse,
}) => {
  const { tGraphMode, tNavigation } = useTranslation();
  const graphMode = useUIStore(selectGraphMode);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const navigateClassic = useUIStore((state) => state.navigateClassic);

  const { graphStats, graphViewMode } = graphMode;

  // Settings is a Classic page: the one way to a shell route leaves Graph
  // mode and lands on /settings (Story 86.9, AD-116).
  const handleSettingsClick = () => {
    navigateClassic('/settings');
  };

  if (collapsed) {
    return (
      <CollapsedGraphSidebar
        navRailState={navRailState}
        graphViewMode={graphViewMode}
        setGraphViewMode={setGraphViewMode}
        tGraphMode={tGraphMode}
        tNavigation={tNavigation}
        onSettingsClick={handleSettingsClick}
      />
    );
  }

  return (
    <div
      className="w-64 bg-sidebar h-full flex flex-col overflow-hidden rounded-b-2xl"
      data-testid="sidebar"
      data-state={navRailState}
    >
      {/* legacy test id — remove in Epic 88 */}
      <span hidden inert data-testid="graph-sidebar-expanded" />
      <BrandLockup />

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-2 pt-2 space-y-5">
        <ViewModeSelector
          graphViewMode={graphViewMode}
          setGraphViewMode={setGraphViewMode}
          tGraphMode={tGraphMode}
        />
        <NetworkStatsCard graphStats={graphStats} tGraphMode={tGraphMode} />
      </div>

      {/* Settings pinned at bottom — same as classic sidebar */}
      <div className="border-t border-border px-2 py-2">
        <button
          type="button"
          onClick={handleSettingsClick}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
          data-testid="graph-sidebar-settings"
        >
          <Settings size={16} />
          <span>{tNavigation('settings')}</span>
        </button>
      </div>
    </div>
  );
};

export default GraphSidebar;
