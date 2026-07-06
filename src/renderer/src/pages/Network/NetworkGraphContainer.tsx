// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { KnowledgeGraphView } from '../../components/RelationshipGraph/KnowledgeGraphView';

interface NetworkGraphContainerProps {
  selectedRelations: string[];
}

export const NetworkGraphContainer: React.FC<NetworkGraphContainerProps> = ({
  selectedRelations,
}) => {
  return (
    <div
      className="rounded-lg overflow-hidden"
      style={{ height: '72vh', minHeight: 560 }}
      data-testid="page-network-graph-container"
    >
      <KnowledgeGraphView
        filterByRelationType={selectedRelations}
        data-testid="page-network-graph-view"
      />
    </div>
  );
};
