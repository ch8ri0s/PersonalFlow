// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeCanvas - Full-screen graph host with overlay compositor
 *
 * Renders KnowledgeGraphView at full viewport height minus toolbar.
 * Derives `filterByRelationType` from the active node mode through the shared
 * `relationsForMode` leaf — the same producer the classic `/network` host uses.
 * Manages floating overlays: search, node detail. If Sigma fails to
 * initialise, the graph area shows Graph mode's load error with Back to
 * Classic (Story 86.7).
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
import { relationsForMode } from '../hooks/domain/graphModeRelations';
import { normalizeGraphNodeMode } from '../hooks/domain/useGraphNodeModePersistence';
import { useGraphModeKeyboard } from './hooks/useGraphModeKeyboard';
import { GraphLoadError } from './GraphLoadError';
import { NoContactsChoices } from '../pages/contacts/NoContactsChoices';

const GraphSearchOverlay = lazy(() => import('./overlays/GraphSearchOverlay'));
const NodeDetailOverlay = lazy(() => import('./overlays/NodeDetailOverlay'));

/** Shown in the graph area when Sigma fails to initialise. */
const sigmaErrorFallback = <GraphLoadError />;

export const GraphModeCanvas: React.FC = () => {
  const graphMode = useUIStore(selectGraphMode);
  const openNodeDetail = useUIStore((state) => state.openNodeDetail);
  const closeNodeDetail = useUIStore((state) => state.closeNodeDetail);
  const closeGraphSearch = useUIStore((state) => state.closeGraphSearch);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );
  // Story 90.8: with no contact at all the graph offers the ways in; Create a
  // contact opens the global add modal, as on `/network`.
  const setShowGlobalAddModal = useUIStore(
    (state) => state.setShowGlobalAddModal
  );
  const openGlobalAddModal = useCallback(
    () => setShowGlobalAddModal(true),
    [setShowGlobalAddModal]
  );

  // Register keyboard shortcuts
  useGraphModeKeyboard();

  // The graph's Escape closes the search overlay alone (Story 86.10); node
  // detail closes with the focus and isolation, inside the graph.
  const searchOverlayOpen = graphMode.searchOverlayOpen;
  const handleEscapeOverlays = useCallback((): boolean => {
    if (!searchOverlayOpen) return false;
    closeGraphSearch();
    return true;
  }, [searchOverlayOpen, closeGraphSearch]);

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

  // Translate view mode to filter props. `relationsForMode` is total over
  // `GraphNodeMode` and returns stable array references, so this can never be
  // `undefined` (= no filter at all) the way the old lookup could.
  const filterByRelationType = useMemo(
    () => relationsForMode(normalizeGraphNodeMode(graphMode.graphViewMode)),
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
          canvasErrorFallback={sigmaErrorFallback}
          onEscapeOverlays={handleEscapeOverlays}
          noContactsContent={
            <NoContactsChoices onCreateContact={openGlobalAddModal} />
          }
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
            knownEntityType={graphMode.selectedNodeEntityType}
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
