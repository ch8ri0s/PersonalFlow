// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { KnowledgeGraphView } from '../../components/RelationshipGraph/KnowledgeGraphView';

interface NetworkGraphContainerProps {
  selectedEntityId: string | null;
  degrees: number;
  selectedRelations: string[];
  tNetwork: (key: string) => string;
}

export const NetworkGraphContainer: React.FC<NetworkGraphContainerProps> = ({
  selectedEntityId,
  degrees,
  selectedRelations,
  tNetwork,
}) => {
  return (
    <div
      className="rounded-lg overflow-hidden"
      style={{ height: '72vh', minHeight: 560 }}
      data-testid="page-network-graph-container"
    >
      {selectedEntityId ? (
        <KnowledgeGraphView
          entityId={selectedEntityId}
          degrees={degrees}
          filterByRelationType={selectedRelations}
          data-testid="page-network-graph-view"
        />
      ) : (
        <div
          className="h-full w-full grid place-items-center text-muted-foreground"
          data-testid="page-network-graph-empty"
        >
          <div className="text-center">
            <div className="text-sm font-medium">
              {tNetwork('searchToExplore')}
            </div>
            <div className="text-xs mt-1">{tNetwork('searchDescription')}</div>
          </div>
        </div>
      )}
    </div>
  );
};
