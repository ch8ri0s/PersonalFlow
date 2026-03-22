// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeCanvas - Full-screen graph host with overlay compositor
 *
 * Renders KnowledgeGraphView at full viewport height minus toolbar.
 * Translates graphViewMode → filterByRelationType props.
 * Manages floating overlays: search, node detail.
 */

import React, { Suspense, lazy, useMemo } from 'react';
import { KnowledgeGraphView } from '../components/RelationshipGraph/KnowledgeGraphView';
import { useUIStore, selectGraphMode } from '../stores/uiStore';
import type { GraphViewMode } from '../stores/uiStore';
import { useGraphModeKeyboard } from './hooks/useGraphModeKeyboard';

const GraphSearchOverlay = lazy(() => import('./overlays/GraphSearchOverlay'));
const NodeDetailOverlay = lazy(() => import('./overlays/NodeDetailOverlay'));

/** Map graphViewMode to the relation types to filter by (empty = no filter) */
const VIEW_MODE_RELATIONS: Partial<Record<GraphViewMode, string[]>> = {
  workRelationships: ['works_at'],
  // Tag mode shows full 3-band layout: tagged_with (Tag→Contact) + works_at (Contact→Company)
  tagLinked: ['tagged_with', 'works_at'],
};

export const GraphModeCanvas: React.FC = () => {
  const graphMode = useUIStore(selectGraphMode);
  const openNodeDetail = useUIStore((state) => state.openNodeDetail);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );

  // Register keyboard shortcuts
  useGraphModeKeyboard();

  const handleNodeClick = (
    nodeId: string,
    nodeLabel?: string,
    nodeEntityType?: string
  ) => {
    openNodeDetail(nodeId, nodeLabel, nodeEntityType);
  };

  const handleNodeDoubleClick = (nodeId: string) => {
    setGraphCenterEntity(nodeId);
  };

  // Translate view mode to filter props
  const filterByRelationType = useMemo(
    () => VIEW_MODE_RELATIONS[graphMode.graphViewMode] || undefined,
    [graphMode.graphViewMode]
  );

  return (
    <div
      className="flex-1 relative overflow-hidden"
      style={{ background: 'var(--gradient-graph-canvas)' }}
      data-testid="graph-mode-canvas"
    >
      {/* Full-screen graph */}
      <div className="absolute inset-0">
        <KnowledgeGraphView
          filterByRelationType={filterByRelationType}
          onNodeClick={handleNodeClick}
          onNodeDoubleClick={handleNodeDoubleClick}
        />
      </div>

      {/* Overlay compositor */}
      <Suspense fallback={null}>
        {graphMode.searchOverlayOpen && <GraphSearchOverlay />}
      </Suspense>

      <Suspense fallback={null}>
        {graphMode.nodeDetailOpen && graphMode.selectedNodeId && (
          <NodeDetailOverlay
            entityId={graphMode.selectedNodeId}
            nodeLabel={graphMode.selectedNodeLabel ?? undefined}
            nodeEntityType={graphMode.selectedNodeEntityType ?? undefined}
          />
        )}
      </Suspense>
    </div>
  );
};

export default GraphModeCanvas;
