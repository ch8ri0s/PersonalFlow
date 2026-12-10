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
  buildFieldSelectionsWithStars,
  computePinValue,
  valuesEqual,
} from './comparisonUtils';

type Side = 'left' | 'right';

/** A single starred pick per field: which side, and the value chosen. */
interface StarPick {
  side: Side;
  value: unknown;
}

interface UseMergeReviewStateProps {
  group: DuplicateGroup;
  onConfirmed?: () => void;
  onDismissed?: () => void;
}

interface UseMergeReviewStateReturn {
  leftEntity: Entity | undefined;
  rightEntity: Entity | undefined;
  fieldComparisons: FieldComparison[];
  /** Whether this exact (field, side, value) is the current star-pick. */
  isValueStarred: (field: string, side: Side, value: unknown) => boolean;
  toggleStar: (field: string, side: Side, value: unknown) => void;
  isSubmitting: boolean;
  error: string | null;
  /** True when the group has more than two members — a 2-way panel can't
   * safely represent it, so confirm is blocked. (Story 52.6 review) */
  unsupportedGroupSize: boolean;
  handleConfirm: () => Promise<void>;
  handleDismiss: () => Promise<void>;
}

/** The starred value per field, without the side it was picked on. */
const starredValues = (
  picks: Record<string, StarPick>
): Record<string, unknown> =>
  Object.fromEntries(Object.entries(picks).map(([f, p]) => [f, p.value]));

/**
 * Resolve a merged group like the classic side-by-side merge does (Duplicates
 * page handleMergeSuccess). Without this the group stays `pending` and its
 * card keeps pointing at the merged-away record. Best-effort: the merge
 * itself already succeeded, so a failure is logged, never surfaced.
 */
const markGroupMerged = async (groupId: string): Promise<void> => {
  const reviewed = await duplicateDirectClient.markReviewed(groupId, 'merge');
  if (!reviewed.success) {
    logger.error('Failed to mark merged group as reviewed:', {
      groupId,
      error: reviewed.error,
    });
  }
};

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

  const [starredPicks, setStarredPicks] = useState<Record<string, StarPick>>(
    {}
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merged, setMerged] = useState(false);

  // A 2-way panel can only faithfully represent a pair; a group with 3+
  // members would silently drop everyone past the first two. (52.6 review)
  const unsupportedGroupSize = entities.length > 2;

  const isValueStarred = useCallback(
    (field: string, side: Side, value: unknown): boolean => {
      const pick = starredPicks[field];
      return pick?.side === side && valuesEqual(pick.value, value);
    },
    [starredPicks]
  );

  const toggleStar = useCallback(
    (field: string, side: Side, value: unknown) => {
      setStarredPicks((prev) => {
        const pick = prev[field];
        if (pick?.side === side && valuesEqual(pick.value, value)) {
          const { [field]: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, [field]: { side, value } };
      });
    },
    []
  );

  const pinStarredPicks = useCallback(
    async (entityId: string): Promise<boolean> => {
      if (!leftEntity || !rightEntity) return true;
      let allSucceeded = true;

      for (const [field, pick] of Object.entries(starredPicks)) {
        // Pin a VALID value: for a multi-value field the whole array with the
        // starred item promoted, not the bare item (which would corrupt the
        // field into a mixed shape at read). (52.6 review)
        const pinValue = computePinValue(
          leftEntity,
          rightEntity,
          field,
          pick.value
        );
        const result = await duplicatePinClient.pinField({
          entityId,
          field,
          value: pinValue,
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
    [leftEntity, rightEntity, starredPicks]
  );

  const handleConfirm = useCallback(async () => {
    if (!leftEntity || !rightEntity || unsupportedGroupSize) return;
    // Guard re-entry: if a prior attempt already merged the pair, don't merge
    // an already-consumed id again — just resolve the group. (52.6 review)
    if (merged) {
      onConfirmed?.();
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const fieldSelections = buildFieldSelectionsWithStars(
        leftEntity,
        rightEntity,
        starredValues(starredPicks)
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

      // The merge succeeded and is irreversible-ish beyond the undo window —
      // record it so a retry never re-merges the consumed id.
      setMerged(true);

      await markGroupMerged(group.id);
      // Pins are best-effort: a pin failure must NOT strand the (already
      // merged) group as unresolved, so we still fire onConfirmed. Surface a
      // non-blocking warning. (52.6 review)
      const pinsSucceeded = await pinStarredPicks(leftEntity.id);
      if (!pinsSucceeded) {
        setError('pinPartial');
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
  }, [
    leftEntity,
    rightEntity,
    unsupportedGroupSize,
    merged,
    group.id,
    executeMerge,
    pinStarredPicks,
    starredPicks,
    onConfirmed,
  ]);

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
    unsupportedGroupSize,
    handleConfirm,
    handleDismiss,
  };
};
