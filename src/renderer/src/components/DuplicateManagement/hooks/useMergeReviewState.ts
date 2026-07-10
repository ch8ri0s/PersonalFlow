// SPDX-License-Identifier: EUPL-1.2
import { useCallback, useMemo, useState } from 'react';
import type { DuplicateGroup } from '../../../../../contracts/dedup/duplicate-detection.contract';
import type { Entity } from '../../../../../types/kg/entity.types';
import {
  duplicateDirectClient,
  duplicatePinClient,
} from '../../../ipc/clients';
import { useMergeOperations } from '../../../hooks';
import { logger } from '../../../utils/logger';
import type { FieldComparison } from '../components';
import {
  buildFieldComparisons,
  buildInitialFieldSelections,
  valuesEqual,
} from './comparisonUtils';

interface UseMergeReviewStateProps {
  group: DuplicateGroup;
  onConfirmed?: () => void;
  onDismissed?: () => void;
}

interface UseMergeReviewStateReturn {
  leftEntity: Entity | undefined;
  rightEntity: Entity | undefined;
  fieldComparisons: FieldComparison[];
  isValueStarred: (field: string, value: unknown) => boolean;
  toggleStar: (field: string, value: unknown) => void;
  isSubmitting: boolean;
  error: string | null;
  handleConfirm: () => Promise<void>;
  handleDismiss: () => Promise<void>;
}

const extractEntities = (members: DuplicateGroup['members']): Entity[] =>
  members?.map((m) => m.entity).filter((e): e is Entity => e != null) || [];

/**
 * State + handlers for `MergeReviewPanel` (Story 52.6). Reuses the same
 * `field_scores`-driven comparison building block as
 * `useComparisonState`/`SideBySideComparisonView`, but adds a lightweight
 * "star-pick" concept on top: for multi-value fields (emails, phones,
 * tags), the user can mark one specific array value as the pinned winner.
 * Confirming runs the existing merge execute, then persists each starred
 * pick via `duplicatePinClient.pinField` (Story 52.5's per-field pin
 * store). Dismissing writes keep_separate via the existing
 * `duplicateDirectClient.dismiss`.
 */
export const useMergeReviewState = ({
  group,
  onConfirmed,
  onDismissed,
}: UseMergeReviewStateProps): UseMergeReviewStateReturn => {
  const { executeMerge } = useMergeOperations();

  const entities = useMemo(
    () => extractEntities(group.members),
    [group.members]
  );
  const leftEntity = entities[0];
  const rightEntity = entities[1];

  const fieldComparisons = useMemo(
    () =>
      leftEntity && rightEntity
        ? buildFieldComparisons(leftEntity, rightEntity, group.members)
        : [],
    [leftEntity, rightEntity, group.members]
  );

  const [starredPicks, setStarredPicks] = useState<Record<string, unknown>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isValueStarred = useCallback(
    (field: string, value: unknown): boolean =>
      Object.prototype.hasOwnProperty.call(starredPicks, field) &&
      valuesEqual(starredPicks[field], value),
    [starredPicks]
  );

  const toggleStar = useCallback((field: string, value: unknown) => {
    setStarredPicks((prev) => {
      if (
        Object.prototype.hasOwnProperty.call(prev, field) &&
        valuesEqual(prev[field], value)
      ) {
        const { [field]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [field]: value };
    });
  }, []);

  const pinStarredPicks = useCallback(
    async (entityId: string): Promise<boolean> => {
      const entries = Object.entries(starredPicks);
      let allSucceeded = true;

      for (const [field, value] of entries) {
        // Sequential by design: pins must land before onConfirmed fires.
        const result = await duplicatePinClient.pinField({
          entityId,
          field,
          value,
        });
        if (!result.success) {
          allSucceeded = false;
          logger.error('Failed to pin field value:', {
            entityId,
            field,
            error: result.error,
          });
        }
      }

      return allSucceeded;
    },
    [starredPicks]
  );

  const handleConfirm = useCallback(async () => {
    if (!leftEntity || !rightEntity) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const fieldSelections = buildInitialFieldSelections(
        leftEntity,
        rightEntity
      );
      const result = await executeMerge({
        primaryEntityId: leftEntity.id,
        duplicateEntityIds: [rightEntity.id],
        fieldSelections,
        createSnapshot: true,
      });

      if (!result) {
        setError('mergeFailed');
        return;
      }

      const pinsSucceeded = await pinStarredPicks(leftEntity.id);
      if (!pinsSucceeded) {
        setError('pinFailed');
        return;
      }

      onConfirmed?.();
    } catch (err) {
      logger.error('MergeReviewPanel confirm failed:', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      setError('mergeFailed');
    } finally {
      setIsSubmitting(false);
    }
  }, [leftEntity, rightEntity, executeMerge, pinStarredPicks, onConfirmed]);

  const handleDismiss = useCallback(async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      const result = await duplicateDirectClient.dismiss(group.id);
      if (!result.success) {
        setError('dismissFailed');
        return;
      }
      onDismissed?.();
    } catch (err) {
      logger.error('MergeReviewPanel dismiss failed:', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      setError('dismissFailed');
    } finally {
      setIsSubmitting(false);
    }
  }, [group.id, onDismissed]);

  return {
    leftEntity,
    rightEntity,
    fieldComparisons,
    isValueStarred,
    toggleStar,
    isSubmitting,
    error,
    handleConfirm,
    handleDismiss,
  };
};
