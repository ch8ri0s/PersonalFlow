// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { KnowledgeGraphView } from '../../components/RelationshipGraph/KnowledgeGraphView';
import type { GraphFocusHandle } from '../../components/RelationshipGraph/KnowledgeGraphView';

interface NetworkGraphContainerProps {
  selectedRelations: string[];
  /** Focus seam owned by the page, filled by the graph (Story 61.4). */
  graphFocusRef?: React.MutableRefObject<GraphFocusHandle | null>;
  /** Re-render signal for the ref-pulled visibility probe (Story 61.4). */
  onGraphRevisionChange?: (revision: number) => void;
}

export const NetworkGraphContainer: React.FC<NetworkGraphContainerProps> = ({
  selectedRelations,
  graphFocusRef,
  onGraphRevisionChange,
}) => {
  return (
    <div
      className="rounded-lg overflow-hidden"
      style={{ height: '72vh', minHeight: 560 }}
      data-testid="page-network-graph-container"
    >
      <KnowledgeGraphView
        filterByRelationType={selectedRelations}
        graphFocusRef={graphFocusRef}
        onGraphRevisionChange={onGraphRevisionChange}
        data-testid="page-network-graph-view"
      />
    </div>
  );
};
