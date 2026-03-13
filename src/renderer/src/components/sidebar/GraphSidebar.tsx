// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Collapsible sidebar for graph mode with view mode selector,
 * degree controls, and network statistics.
 *
 * Simplified layout: ViewModeSelector -> DegreeSelector -> NetworkStatsCard
 */

import React from 'react';
import { ChevronsLeft, ChevronsRight, Globe, Network, Tag } from 'lucide-react';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import type { GraphStats, GraphViewMode } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { tid, SidebarLogo, useDarkModeShadow } from './components';

const FALLBACK_PREFIX = 'graph-sidebar';

const DEGREE_OPTIONS = [1, 2, 3] as const;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Collapsed sidebar showing compact node/link counts and expand button */
const CollapsedGraphSidebar: React.FC<{
  isDev: boolean;
  graphStats: GraphStats;
  onCollapse: () => void;
  tGraphMode: (key: string) => string;
  shadow: string;
}> = ({ isDev, graphStats, onCollapse, tGraphMode, shadow }) => (
  <div
    className="w-16 bg-sidebar h-screen flex flex-col border-r border-border"
    data-testid="graph-sidebar-collapsed"
    style={{ boxShadow: shadow }}
  >
    {/* Logo header */}
    <div className="h-[52px] flex items-center justify-center">
      <SidebarLogo isDev={isDev} fallbackPrefix={FALLBACK_PREFIX} />
    </div>

    {/* Compact stats */}
    <div className="flex-1 flex flex-col items-center gap-3 pt-4">
      <div className="text-center" data-testid="graph-sidebar-node-count">
        <div className="text-lg font-bold text-foreground">
          {graphStats.nodeCount}
        </div>
        <div className="text-[9px] uppercase text-muted-foreground tracking-wider">
          {tGraphMode('sidebar.nodes')}
        </div>
      </div>
      <div className="text-center" data-testid="graph-sidebar-edge-count">
        <div className="text-lg font-bold text-foreground">
          {graphStats.edgeCount}
        </div>
        <div className="text-[9px] uppercase text-muted-foreground tracking-wider">
          {tGraphMode('sidebar.links')}
        </div>
      </div>
    </div>

    {/* Expand toggle */}
    <div className="p-2 flex justify-center">
      <button
        onClick={onCollapse}
        className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
        aria-label={tGraphMode('sidebar.expand')}
        data-testid="graph-sidebar-expand-button"
      >
        <ChevronsRight size={16} />
      </button>
    </div>
  </div>
);

/** View mode selector with selectable cards */
const ViewModeSelector: React.FC<{
  graphViewMode: GraphViewMode;
  setGraphViewMode: (mode: GraphViewMode) => void;
  tGraphMode: (key: string) => string;
}> = ({ graphViewMode, setGraphViewMode, tGraphMode }) => (
  <div>
    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
      {tGraphMode('sidebar.viewMode')}
    </label>
    <div className="space-y-2">
      {/* All Relationships card */}
      <button
        onClick={() => setGraphViewMode('allRelationships')}
        className={`w-full text-left rounded-lg border px-3 py-2.5 transition-colors ${
          graphViewMode === 'allRelationships'
            ? 'border-action-primary bg-action-primary/5'
            : 'border-border hover:border-foreground'
        }`}
        data-testid="graph-sidebar-viewmode-allRelationships"
      >
        <div className="flex items-center gap-2 mb-1">
          <Globe size={14} className="text-foreground shrink-0" />
          <span className="text-sm font-medium text-foreground">
            {tGraphMode('sidebar.allRelationships')}
          </span>
        </div>
        <p className="text-xs text-muted-foreground pl-[22px]">
          {tGraphMode('sidebar.allRelationshipsDesc')}
        </p>
      </button>

      {/* Work Relationships card */}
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

      {/* Tag Linked card */}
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

/** Degree selector with Level 1/2/3 buttons and dynamic description */
const DegreeSelector: React.FC<{
  degrees: number;
  setGraphDegrees: (deg: number) => void;
  tGraphMode: (key: string) => string;
}> = ({ degrees, setGraphDegrees, tGraphMode }) => {
  const degreeDescriptions: Record<number, string> = {
    1: tGraphMode('sidebar.degree1Desc'),
    2: tGraphMode('sidebar.degree2Desc'),
    3: tGraphMode('sidebar.degree3Desc'),
  };

  return (
    <div>
      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
        {tGraphMode('sidebar.degreeLabel')}
      </label>
      <div className="flex gap-1">
        {DEGREE_OPTIONS.map((deg) => (
          <Button
            key={deg}
            variant={degrees === deg ? 'default' : 'outline'}
            size="sm"
            onClick={() => setGraphDegrees(deg)}
            className="flex-1 h-8 text-xs"
            data-testid={`graph-sidebar-degree-${deg}`}
          >
            {tGraphMode(`sidebar.degree${deg}Label`)}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        {degreeDescriptions[degrees]}
      </p>
    </div>
  );
};

/** Network statistics card showing node and link counts */
const NetworkStatsCard: React.FC<{
  graphStats: GraphStats;
  tGraphMode: (key: string) => string;
}> = ({ graphStats, tGraphMode }) => (
  <div>
    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block">
      {tGraphMode('sidebar.networkStats')}
    </label>
    <div className="grid grid-cols-2 gap-2">
      <div
        className="bg-muted/50 rounded-lg px-3 py-2 text-center"
        data-testid="graph-sidebar-stat-nodes"
      >
        <div className="text-xl font-bold text-action-primary">
          {graphStats.nodeCount}
        </div>
        <div className="text-[10px] text-muted-foreground uppercase">
          {tGraphMode('sidebar.nodes')}
        </div>
      </div>
      <div
        className="bg-muted/50 rounded-lg px-3 py-2 text-center"
        data-testid="graph-sidebar-stat-links"
      >
        <div className="text-xl font-bold text-action-primary">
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
  onCollapse: () => void;
}

export const GraphSidebar: React.FC<GraphSidebarProps> = ({
  collapsed,
  onCollapse,
}) => {
  const { tGraphMode } = useTranslation();
  const graphMode = useUIStore(selectGraphMode);
  const setGraphDegrees = useUIStore((state) => state.setGraphDegrees);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const shadow = useDarkModeShadow();

  const isDev = process.env.NODE_ENV === 'development';
  const { graphStats, graphViewMode } = graphMode;

  if (collapsed) {
    return (
      <CollapsedGraphSidebar
        isDev={isDev}
        graphStats={graphStats}
        onCollapse={onCollapse}
        tGraphMode={tGraphMode}
        shadow={shadow}
      />
    );
  }

  return (
    <div
      className="w-64 bg-sidebar h-screen flex flex-col border-r border-border"
      data-testid="graph-sidebar-expanded"
      style={{ boxShadow: shadow }}
    >
      {/* Header with logo and collapse button */}
      <div
        className="h-[52px] px-4 flex items-center justify-between"
        data-testid={tid(undefined, 'header', FALLBACK_PREFIX)}
      >
        <div className="flex items-center gap-2">
          <SidebarLogo isDev={isDev} fallbackPrefix={FALLBACK_PREFIX} />
          <span className="text-[15px] font-medium text-sidebar-foreground">
            Personal<span style={{ color: 'var(--action-primary)' }}>FLOW</span>
            {isDev && (
              <span className="text-orange-500 text-xs ml-1">(Dev)</span>
            )}
          </span>
        </div>
        <button
          onClick={onCollapse}
          className="text-muted-foreground hover:text-foreground p-1 rounded-md hover:bg-sidebar-accent transition-colors"
          aria-label={tGraphMode('sidebar.collapse')}
          data-testid="graph-sidebar-collapse-button"
        >
          <ChevronsLeft size={18} />
        </button>
      </div>

      {/* Title and subtitle */}
      <div className="px-4 pb-3">
        <h2 className="text-sm font-semibold text-foreground">
          {tGraphMode('sidebar.title')}
        </h2>
        <p className="text-xs text-muted-foreground">
          {tGraphMode('sidebar.subtitle')}
        </p>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
        <ViewModeSelector
          graphViewMode={graphViewMode}
          setGraphViewMode={setGraphViewMode}
          tGraphMode={tGraphMode}
        />
        <DegreeSelector
          degrees={graphMode.degrees}
          setGraphDegrees={setGraphDegrees}
          tGraphMode={tGraphMode}
        />
        <NetworkStatsCard graphStats={graphStats} tGraphMode={tGraphMode} />
      </div>
    </div>
  );
};

export default GraphSidebar;
