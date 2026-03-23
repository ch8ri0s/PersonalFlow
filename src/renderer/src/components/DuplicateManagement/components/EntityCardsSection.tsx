// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Entity } from '../../../../../types/kg/entity.types';
import { EntityCard } from './EntityCard';
import { useTranslation } from '../../../hooks';

interface EntityCardsSectionProps {
  leftEntity: Entity;
  rightEntity: Entity;
  selectionCounts: { left: number; right: number };
  totalFields: number;
  onSelectAllLeft: () => void;
  onSelectAllRight: () => void;
}

/**
 * Section displaying entity cards for the two entities being compared
 * Shows selection counts and provides "Select All" actions for each
 */
export const EntityCardsSection: React.FC<EntityCardsSectionProps> = ({
  leftEntity,
  rightEntity,
  selectionCounts,
  totalFields,
  onSelectAllLeft,
  onSelectAllRight,
}) => {
  const { tAccessibility, tDuplicates, tNetwork } = useTranslation();

  return (
    <section
      className="grid grid-cols-2 gap-6"
      aria-label={tAccessibility('entitiesCompared')}
      data-testid="duplicates-comparison-entities"
    >
      <EntityCard
        entity={leftEntity}
        label={tDuplicates('entityAPrimary')}
        sublabel={leftEntity.name || tNetwork('untitled')}
        selectedCount={selectionCounts.left}
        totalFields={totalFields}
        onSelectAll={onSelectAllLeft}
        testIdPrefix="duplicates-comparison-entity-a"
        accent="blue"
      />
      <EntityCard
        entity={rightEntity}
        label={tDuplicates('entityB')}
        sublabel={rightEntity.name || tNetwork('untitled')}
        selectedCount={selectionCounts.right}
        totalFields={totalFields}
        onSelectAll={onSelectAllRight}
        testIdPrefix="duplicates-comparison-entity-b"
        accent="amber"
      />
    </section>
  );
};
