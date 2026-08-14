// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { RelationshipHeader } from './components/RelationshipHeader';
import { RelationshipItem } from './components/RelationshipItem';
import type { Relationship } from './RelationshipDiscovery.types';

// Relationship is defined in ./RelationshipDiscovery.types (leaf) to avoid a
// runtime import cycle with child components; re-exported here to preserve the
// public surface for existing consumers.
export type { Relationship };

interface RelationshipDiscoveryProps {
  relationships: Relationship[];
  onViewGraph?: () => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  onSaveRelationship?: (relationshipId: string) => void;
  'data-testid'?: string;
}

const createTestIdGetter = (baseId: string | undefined) => {
  return (suffix: string): string => {
    return baseId ? `${baseId}-${suffix}` : `relationship-discovery-${suffix}`;
  };
};

export const RelationshipDiscovery: React.FC<RelationshipDiscoveryProps> = ({
  relationships,
  onViewGraph,
  onIgnoreRelationship,
  onSaveRelationship,
  'data-testid': dataTestId,
}) => {
  const getTestId = createTestIdGetter(dataTestId);

  if (!relationships || relationships.length === 0) {
    return (
      <div data-testid={getTestId('empty')} className="no-relationships">
        No relationships discovered.
      </div>
    );
  }

  return (
    <div
      data-testid={dataTestId || 'relationship-discovery'}
      className="relationship-discovery"
    >
      <RelationshipHeader onViewGraph={onViewGraph} getTestId={getTestId} />

      <div data-testid={getTestId('list')} className="relationship-list">
        {relationships.map((relationship) => (
          <RelationshipItem
            key={relationship.id}
            relationship={relationship}
            onSaveRelationship={onSaveRelationship}
            onIgnoreRelationship={onIgnoreRelationship}
            getTestId={getTestId}
          />
        ))}
      </div>
    </div>
  );
};
