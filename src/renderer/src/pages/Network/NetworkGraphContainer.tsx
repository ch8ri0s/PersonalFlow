// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { KnowledgeGraphView } from '../../components/RelationshipGraph/KnowledgeGraphView';
import type { GraphFocusHandle } from '../../components/RelationshipGraph/KnowledgeGraphView';
import { relationsForMode } from '../../hooks/domain/graphModeRelations';
import { normalizeGraphNodeMode } from '../../hooks/domain/useGraphNodeModePersistence';
import { useUIStore } from '../../stores/uiStore';

interface NetworkGraphContainerProps {
  /** Focus seam owned by the page, filled by the graph (Story 61.4). */
  graphFocusRef?: React.MutableRefObject<GraphFocusHandle | null>;
  /** Re-render signal for the ref-pulled visibility probe (Story 61.4). */
  onGraphRevisionChange?: (revision: number) => void;
}

export const NetworkGraphContainer: React.FC<NetworkGraphContainerProps> = ({
  graphFocusRef,
  onGraphRevisionChange,
}) => {
  // Story 61.6c — the classic host derives the relation filter from the active
  // node mode, exactly like `GraphModeCanvas`. It reads the store field rather
  // than calling `useGraphNodeModePersistence()`: that hook already runs one
  // layer down inside `KnowledgeGraphView`, and a second call would fire a
  // second settings read and a second fire-and-forget persist.
  const viewMode = useUIStore((state) => state.graphMode.graphViewMode);
  const filterByRelationType = relationsForMode(
    normalizeGraphNodeMode(viewMode)
  );

  return (
    <div
      className="rounded-lg overflow-hidden"
      style={{ height: '72vh', minHeight: 560 }}
      data-testid="page-network-graph-container"
    >
      <KnowledgeGraphView
        filterByRelationType={filterByRelationType}
        graphFocusRef={graphFocusRef}
        onGraphRevisionChange={onGraphRevisionChange}
        data-testid="page-network-graph-view"
      />
    </div>
  );
};
