// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphSidebar - Collapsible sidebar for graph mode.
 *
 * Layout mirrors classic sidebar: brand lockup, graph controls,
 * settings pinned at bottom.
 */

import React from 'react';
import { Globe, Network, Settings, Tag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useUIStore, selectGraphMode } from '../../stores/uiStore';
import type { GraphStats, GraphViewMode } from '../../stores/uiStore';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { BrandMark, BrandLockup } from './components';

const MIN_CONNECTION_OPTIONS = [0, 1, 2] as const;

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Collapsed sidebar showing compact node/link counts and expand button */
const CollapsedGraphSidebar: React.FC<{
  graphStats: GraphStats;
  tGraphMode: (key: string) => string;
  tNavigation: (key: string) => string;
  onSettingsClick: () => void;
}> = ({ graphStats, tGraphMode, tNavigation, onSettingsClick }) => {
  return (
    <div
      className="w-16 bg-sidebar h-full flex flex-col overflow-hidden rounded-b-2xl"
      data-testid="graph-sidebar-collapsed"
    >
      <BrandMark />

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

/** Min-connections filter selector (0 = all, 1 = ≥1 connection, 2 = ≥2 connections) */
const MinConnectionsSelector: React.FC<{
  minSeedConnections: number;
  setMinSeedConnections: (min: number) => void;
  tGraphMode: (key: string) => string;
}> = ({ minSeedConnections, setMinSeedConnections, tGraphMode }) => {
  const labels: Record<number, string> = {
    0: tGraphMode('sidebar.minConn0Label'),
    1: tGraphMode('sidebar.minConn1Label'),
    2: tGraphMode('sidebar.minConn2Label'),
  };
  const descriptions: Record<number, string> = {
    0: tGraphMode('sidebar.minConn0Desc'),
    1: tGraphMode('sidebar.minConn1Desc'),
    2: tGraphMode('sidebar.minConn2Desc'),
  };

  return (
    <div>
      <label className="text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-wider mb-2 block px-1">
        {tGraphMode('sidebar.minConnectionsLabel')}
      </label>
      <div className="flex gap-1">
        {MIN_CONNECTION_OPTIONS.map((min) => (
          <Button
            key={`minconn-${min}`}
            variant={minSeedConnections === min ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMinSeedConnections(min)}
            className="flex-1 h-8 text-xs"
            data-testid={`graph-sidebar-minconn-${min}`}
          >
            {labels[min]}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground mt-2 px-1">
        {descriptions[minSeedConnections]}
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
  onCollapse: _onCollapse,
}) => {
  const { tGraphMode, tNavigation } = useTranslation();
  const navigate = useNavigate();
  const graphMode = useUIStore(selectGraphMode);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const setMinSeedConnections = useUIStore(
    (state) => state.setMinSeedConnections
  );
  const switchToClassic = useUIStore((state) => state.switchToClassic);

  const { graphStats, graphViewMode, minSeedConnections } = graphMode;

  // Settings lives under AppLayout's classic routing; AppRoutes bypasses
  // React Router entirely while viewMode is 'graph' (see AppRoutes.tsx), so
  // leaving graph view is required before the /settings route can mount.
  const handleSettingsClick = () => {
    switchToClassic();
    navigate('/settings');
  };

  if (collapsed) {
    return (
      <CollapsedGraphSidebar
        graphStats={graphStats}
        tGraphMode={tGraphMode}
        tNavigation={tNavigation}
        onSettingsClick={handleSettingsClick}
      />
    );
  }

  return (
    <div
      className="w-64 bg-sidebar h-full flex flex-col overflow-hidden rounded-b-2xl"
      data-testid="graph-sidebar-expanded"
    >
      <BrandLockup />

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-2 pt-2 space-y-5">
        <ViewModeSelector
          graphViewMode={graphViewMode}
          setGraphViewMode={setGraphViewMode}
          tGraphMode={tGraphMode}
        />
        <MinConnectionsSelector
          minSeedConnections={minSeedConnections}
          setMinSeedConnections={setMinSeedConnections}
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
