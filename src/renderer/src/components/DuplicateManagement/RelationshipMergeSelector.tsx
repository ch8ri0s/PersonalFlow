// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import type {
  RelationshipHandling,
  RelationshipMergeStrategy,
} from '../../../../contracts/dedup/merge-operations.contract';
import { RELATIONSHIP_TYPES } from './components/relationshipMerge';
import { RelationshipTypeSelector } from './components/relationshipMerge';
import { SelectorHeader } from './components/relationshipMerge';
import { getRelationshipCount } from './components/relationshipMerge';

interface RelationshipMergeSelectorProps {
  relationshipHandling: RelationshipHandling;
  onChange: (handling: RelationshipHandling) => void;
  primaryEntityRelationships?: {
    emails: number;
    phones: number;
    companies: number;
  };
  duplicateEntityRelationships?: {
    emails: number;
    phones: number;
    companies: number;
  };
  disabled?: boolean;
}

export const RelationshipMergeSelector: React.FC<
  RelationshipMergeSelectorProps
> = ({
  relationshipHandling,
  onChange,
  primaryEntityRelationships,
  duplicateEntityRelationships,
  disabled = false,
}) => {
  const handleStrategyChange = useCallback(
    (key: keyof RelationshipHandling, strategy: RelationshipMergeStrategy) => {
      onChange({
        ...relationshipHandling,
        [key]: strategy,
      });
    },
    [relationshipHandling, onChange]
  );

  return (
    <div className="space-y-4" data-testid="relationship-merge-selector">
      <SelectorHeader />

      <div className="space-y-3">
        {RELATIONSHIP_TYPES.map((type) => {
          const counts = getRelationshipCount(
            type.key,
            primaryEntityRelationships,
            duplicateEntityRelationships
          );
          const currentStrategy =
            relationshipHandling[type.key] || type.defaultStrategy;

          return (
            <RelationshipTypeSelector
              key={type.key}
              type={type}
              counts={counts}
              currentStrategy={currentStrategy}
              disabled={disabled}
              onStrategyChange={(strategy) =>
                handleStrategyChange(type.key, strategy)
              }
            />
          );
        })}
      </div>
    </div>
  );
};

// Default relationship handling values
export const DEFAULT_RELATIONSHIP_HANDLING: RelationshipHandling = {
  emails: 'merge_all',
  phones: 'merge_all',
  companies: 'keep_primary',
};
