// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useMemo, useEffect } from 'react';
import type { DuplicateGroup } from '../../../../../contracts/dedup/duplicate-detection.contract';
import type { Entity } from '../../../../../types/kg/entity.types';
import type {
  FieldSelections,
  RelationshipHandling,
} from '../../../../../contracts/dedup/merge-operations.contract';
import { DEFAULT_RELATIONSHIP_HANDLING } from '../RelationshipMergeSelector';
import type { FieldComparison } from '../components';
import {
  buildInitialFieldSelections,
  countSelections,
  buildFieldComparisons,
  updateAllFieldSelections,
} from './comparisonUtils';

interface UseComparisonStateProps {
  group: DuplicateGroup;
}

interface UseComparisonStateReturn {
  entities: Entity[];
  leftEntity: Entity | undefined;
  rightEntity: Entity | undefined;
  fieldSelections: FieldSelections;
  showPreview: boolean;
  showRelationshipSettings: boolean;
  relationshipHandling: RelationshipHandling;
  selectionCounts: { left: number; right: number };
  fieldComparisons: FieldComparison[];
  handleFieldSelection: (fieldName: string, entityId: string) => void;
  selectAllFromEntity: (entityId: string) => void;
  handleMergeClick: () => void;
  handleCancelPreview: () => void;
  toggleRelationshipSettings: () => void;
  setRelationshipHandling: (handling: RelationshipHandling) => void;
}

const extractEntities = (members: DuplicateGroup['members']): Entity[] =>
  members?.map((m) => m.entity).filter((e): e is Entity => e != null) || [];

export const useComparisonState = ({
  group,
}: UseComparisonStateProps): UseComparisonStateReturn => {
  const entities = useMemo(
    () => extractEntities(group.members),
    [group.members]
  );
  const leftEntity = entities[0];
  const rightEntity = entities[1];

  // State
  const [fieldSelections, setFieldSelections] = useState<FieldSelections>({});
  const [showPreview, setShowPreview] = useState(false);
  const [showRelationshipSettings, setShowRelationshipSettings] =
    useState(false);
  const [relationshipHandling, setRelationshipHandling] =
    useState<RelationshipHandling>(DEFAULT_RELATIONSHIP_HANDLING);

  // Initialize field selections when entities change
  const initialFieldSelections = useMemo(
    () =>
      leftEntity && rightEntity
        ? buildInitialFieldSelections(leftEntity, rightEntity)
        : {},
    [leftEntity, rightEntity]
  );

  useEffect(() => {
    const hasInitial = Object.keys(initialFieldSelections).length > 0;
    const isEmpty = Object.keys(fieldSelections).length === 0;
    if (hasInitial && isEmpty) {
      setFieldSelections(initialFieldSelections);
    }
  }, [initialFieldSelections, fieldSelections]);

  // Callbacks
  const handleFieldSelection = useCallback(
    (fieldName: string, entityId: string) => {
      setFieldSelections((prev) => ({ ...prev, [fieldName]: entityId }));
    },
    []
  );

  const selectAllFromEntity = useCallback((entityId: string) => {
    setFieldSelections((prev) => updateAllFieldSelections(prev, entityId));
  }, []);

  const handleMergeClick = useCallback(() => setShowPreview(true), []);
  const handleCancelPreview = useCallback(() => setShowPreview(false), []);
  const toggleRelationshipSettings = useCallback(
    () => setShowRelationshipSettings((prev) => !prev),
    []
  );

  // Computed values
  const selectionCounts = useMemo(
    () =>
      leftEntity && rightEntity
        ? countSelections(fieldSelections, leftEntity.id, rightEntity.id)
        : { left: 0, right: 0 },
    [fieldSelections, leftEntity, rightEntity]
  );

  const fieldComparisons = useMemo(
    () =>
      leftEntity && rightEntity
        ? buildFieldComparisons(leftEntity, rightEntity, group.members)
        : [],
    [leftEntity, rightEntity, group.members]
  );

  return {
    entities,
    leftEntity,
    rightEntity,
    fieldSelections,
    showPreview,
    showRelationshipSettings,
    relationshipHandling,
    selectionCounts,
    fieldComparisons,
    handleFieldSelection,
    selectAllFromEntity,
    handleMergeClick,
    handleCancelPreview,
    toggleRelationshipSettings,
    setRelationshipHandling,
  };
};
