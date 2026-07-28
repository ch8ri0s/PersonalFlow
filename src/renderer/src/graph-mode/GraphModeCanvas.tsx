// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeCanvas - Full-screen graph host with overlay compositor
 *
 * Renders KnowledgeGraphView at full viewport height minus toolbar.
 * Translates graphViewMode → filterByRelationType props.
 * Manages floating overlays: search, node detail.
 */

import React, {
  Suspense,
  lazy,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { KnowledgeGraphView } from '../components/RelationshipGraph/KnowledgeGraphView';
import type { GraphFocusHandle } from '../components/RelationshipGraph/KnowledgeGraphView';
import { useUIStore, selectGraphMode } from '../stores/uiStore';
import type { GraphViewMode } from '../stores/uiStore';
import { useGraphModeKeyboard } from './hooks/useGraphModeKeyboard';

const GraphSearchOverlay = lazy(() => import('./overlays/GraphSearchOverlay'));
const NodeDetailOverlay = lazy(() => import('./overlays/NodeDetailOverlay'));

/** Map graphViewMode to the relation types to filter by (empty = no filter) */
const VIEW_MODE_RELATIONS: Partial<Record<GraphViewMode, string[]>> = {
  workRelationships: ['works_at'],
  // Tag mode is a contact↔tag-hub graph only (Story 61.2) — `works_at` no
  // longer belongs to it, and Companies are not seeded at all.
  tagLinked: ['tagged_with'],
};

export const GraphModeCanvas: React.FC = () => {
  const graphMode = useUIStore(selectGraphMode);
  const openNodeDetail = useUIStore((state) => state.openNodeDetail);
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );

  // Register keyboard shortcuts
  useGraphModeKeyboard();

  // ── Focus seam (Story 61.4) ────────────────────────────────────────────────
  // This component is the common parent of the graph, the search overlay and
  // the node detail overlay, so a plain ref reaches all three — no store-held
  // callables needed. `graphRevision` re-keys the overlays' annotation memos,
  // since visibility is pulled through a ref and refs do not re-render.
  const graphFocusRef = useRef<GraphFocusHandle | null>(null);
  const [graphRevision, setGraphRevision] = useState(0);

  const focusEntity = useCallback((entityId: string) => {
    graphFocusRef.current?.focusEntity(entityId);
  }, []);
  const isEntityVisible = useCallback(
    (entityId: string) =>
      graphFocusRef.current?.isEntityVisible(entityId) ?? true,
    []
  );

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
          onPaneClick={closeNodeDetail}
          graphFocusRef={graphFocusRef}
          onGraphRevisionChange={setGraphRevision}
        />
      </div>

      {/* Overlay compositor */}
      <Suspense fallback={null}>
        {graphMode.searchOverlayOpen && (
          <GraphSearchOverlay
            onFocusEntity={focusEntity}
            isEntityVisible={isEntityVisible}
            graphRevision={graphRevision}
          />
        )}
      </Suspense>

      <Suspense fallback={null}>
        {graphMode.nodeDetailOpen && graphMode.selectedNodeId && (
          <NodeDetailOverlay
            entityId={graphMode.selectedNodeId}
            onFocusMember={focusEntity}
            isMemberVisible={isEntityVisible}
            graphRevision={graphRevision}
          />
        )}
      </Suspense>
    </div>
  );
};

export default GraphModeCanvas;
