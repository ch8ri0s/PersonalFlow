// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Collapsible sidebar for graph mode.
 *
 * Layout mirrors classic sidebar: brand lockup, graph controls,
 * settings pinned at bottom.
 */

import React from 'react';
import { ChevronsRight, Globe, Network, Settings, Tag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import type { GraphStats, GraphViewMode } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { tid } from './components';
import symbolSvg from '../../assets/symbol.svg';

const FALLBACK_PREFIX = 'graph-sidebar';

const DEGREE_OPTIONS = [1, 2, 3] as const;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Collapsed sidebar showing compact node/link counts and expand button */
const CollapsedGraphSidebar: React.FC<{
  graphStats: GraphStats;
  onCollapse: () => void;
  tGraphMode: (key: string) => string;
  tNavigation: (key: string) => string;
}> = ({ graphStats, onCollapse, tGraphMode, tNavigation }) => {
  const navigate = useNavigate();
  return (
    <div
      className="w-16 bg-sidebar h-full flex flex-col overflow-hidden"
      data-testid="graph-sidebar-collapsed"
    >
      {/* Brand mark */}
      <div
        className="w-[34px] h-[34px] rounded-[9px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center mx-auto mt-3 mb-2 flex-shrink-0 shadow-[0_2px_8px_rgba(242,153,74,0.35)]"
        aria-label="PersonalFLOW"
        role="img"
      >
        <img
          src={symbolSvg}
          alt=""
          className="w-[22px] h-[22px]"
          style={{ filter: 'brightness(0) invert(1)' }}
        />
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

        {/* Expand toggle */}
        <button
          onClick={onCollapse}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
          aria-label={tGraphMode('sidebar.expand')}
          data-testid="graph-sidebar-expand-button"
        >
          <ChevronsRight size={16} />
        </button>
      </div>

      {/* Settings pinned at bottom */}
      <div className="py-1 border-t border-border">
        <button
          onClick={() => navigate('/settings')}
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
  graphViewMode: GraphViewMode;
  setGraphViewMode: (mode: GraphViewMode) => void;
  tGraphMode: (key: string) => string;
}> = ({ graphViewMode, setGraphViewMode, tGraphMode }) => (
  <div>
    <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
      {tGraphMode('sidebar.viewMode')}
    </label>
    <div className="space-y-1.5">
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
      <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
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
      <p className="text-xs text-muted-foreground mt-2 px-1">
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
    <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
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
  const { tGraphMode, tNavigation } = useTranslation();
  const navigate = useNavigate();
  const graphMode = useUIStore(selectGraphMode);
  const setGraphDegrees = useUIStore((state) => state.setGraphDegrees);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);

  const { graphStats, graphViewMode } = graphMode;

  if (collapsed) {
    return (
      <CollapsedGraphSidebar
        graphStats={graphStats}
        onCollapse={onCollapse}
        tGraphMode={tGraphMode}
        tNavigation={tNavigation}
      />
    );
  }

  return (
    <div
      className="w-64 bg-sidebar h-full flex flex-col overflow-hidden"
      data-testid="graph-sidebar-expanded"
    >
      {/* Brand lockup — same as classic Expanded.tsx */}
      <div
        className="flex items-center px-3 py-3 border-b border-border/30 mb-1.5 flex-shrink-0"
        data-testid={tid(undefined, 'header', FALLBACK_PREFIX)}
      >
        <div
          className="w-[22px] h-[22px] rounded-[6px] bg-gradient-to-br from-[#F2994A] to-[#e07740] flex items-center justify-center flex-shrink-0 shadow-[0_1px_6px_rgba(242,153,74,0.35)]"
          aria-hidden="true"
        >
          <img
            src={symbolSvg}
            alt=""
            className="w-[14px] h-[14px]"
            style={{ filter: 'brightness(0) invert(1)' }}
          />
        </div>
        <div
          className="ml-2 flex flex-col leading-none"
          aria-label="PersonalFLOW"
        >
          <span className="text-[0.68rem] font-normal text-foreground/50">
            Personal
          </span>
          <span className="text-[0.95rem] font-extrabold text-[#F2994A] tracking-widest leading-tight">
            FLOW
          </span>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-2 pt-2 space-y-5">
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

      {/* Settings pinned at bottom — same as classic sidebar */}
      <div className="border-t border-border px-2 py-2">
        <button
          onClick={() => navigate('/settings')}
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
