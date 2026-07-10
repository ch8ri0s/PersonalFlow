// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../../../../types/kg/entity.types';
import type { DuplicateGroupMember } from '../../../../../contracts/dedup/duplicate-detection.contract';
import type { FieldSelections } from '../../../../../contracts/dedup/merge-operations.contract';
import type { FieldComparison } from '../components';
import { fieldNameToLabel, FIELD_ORDER } from '../components';

const isEmptyValue = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

/**
 * Value equality that handles array/object property values (emails, phones)
 * — strict equality on references would flag identical arrays as different.
 * Exported for reuse by MergeReviewPanel's star-pick toggling, which needs
 * to detect whether a clicked value is already the pinned pick for a field.
 */
export const valuesEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
};

export const buildInitialFieldSelections = (
  leftEntity: Entity,
  rightEntity: Entity
): FieldSelections => {
  const leftData = leftEntity.properties || {};
  const rightData = rightEntity.properties || {};
  const allFields = new Set([
    ...Object.keys(leftData),
    ...Object.keys(rightData),
  ]);
  const initial: FieldSelections = {};

  allFields.forEach((field) => {
    initial[field] = isEmptyValue(leftData[field])
      ? rightEntity.id
      : leftEntity.id;
  });

  return initial;
};

export const countSelections = (
  fieldSelections: FieldSelections,
  leftEntityId: string,
  rightEntityId: string
): { left: number; right: number } => {
  const counts = { left: 0, right: 0 };
  Object.values(fieldSelections).forEach((entityId) => {
    if (entityId === leftEntityId) counts.left++;
    else if (entityId === rightEntityId) counts.right++;
  });
  return counts;
};

const createComparison = (
  fieldName: string,
  leftData: Record<string, unknown>,
  rightData: Record<string, unknown>,
  leftScores: Record<string, number>,
  rightScores: Record<string, number>
): FieldComparison => ({
  fieldName,
  label: fieldNameToLabel(fieldName),
  leftValue: leftData[fieldName],
  rightValue: rightData[fieldName],
  isDifferent: !valuesEqual(leftData[fieldName], rightData[fieldName]),
  similarity: leftScores[fieldName] || rightScores[fieldName],
});

export const buildFieldComparisons = (
  leftEntity: Entity,
  rightEntity: Entity,
  members: DuplicateGroupMember[] | undefined
): FieldComparison[] => {
  const leftData = leftEntity.properties || {};
  const rightData = rightEntity.properties || {};
  const allFieldNames = new Set([
    ...Object.keys(leftData),
    ...Object.keys(rightData),
  ]);
  const leftMember = members?.find((m) => m.entity_id === leftEntity.id);
  const rightMember = members?.find((m) => m.entity_id === rightEntity.id);
  const leftScores = leftMember?.field_scores || {};
  const rightScores = rightMember?.field_scores || {};

  const comparisons: FieldComparison[] = [];

  // Add comparisons in field order first
  FIELD_ORDER.forEach((f) => {
    if (allFieldNames.has(f)) {
      comparisons.push(
        createComparison(f, leftData, rightData, leftScores, rightScores)
      );
    }
  });

  // Add remaining fields
  allFieldNames.forEach((f) => {
    if (!FIELD_ORDER.includes(f)) {
      comparisons.push(
        createComparison(f, leftData, rightData, leftScores, rightScores)
      );
    }
  });

  return comparisons;
};

export const updateAllFieldSelections = (
  current: FieldSelections,
  newEntityId: string
): FieldSelections => {
  const updated: FieldSelections = {};
  Object.keys(current).forEach((field) => {
    updated[field] = newEntityId;
  });
  return updated;
};
