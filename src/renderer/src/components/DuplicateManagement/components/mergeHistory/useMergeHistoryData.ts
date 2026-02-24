// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useState, useCallback } from 'react';
import type { MergeHistory } from '../../../../../../contracts/dedup/merge-operations.contract';

interface UseMergeHistoryDataProps {
  entityId?: string;
  currentPage: number;
  pageSize: number;
  recentMergesLimit: number;
  getMergeHistory: (params: {
    entityId: string;
    limit: number;
    offset: number;
  }) => void;
  getRecentMerges: (limit: number) => void;
  canUndoMerge: (mergeId: string) => Promise<{ can_undo: boolean } | null>;
  displayData: MergeHistory[];
}

interface UseMergeHistoryDataReturn {
  undoChecks: Record<string, boolean>;
  loadHistory: () => void;
}

export const useMergeHistoryData = ({
  entityId,
  currentPage,
  pageSize,
  recentMergesLimit,
  getMergeHistory,
  getRecentMerges,
  canUndoMerge,
  displayData,
}: UseMergeHistoryDataProps): UseMergeHistoryDataReturn => {
  const [undoChecks, setUndoChecks] = useState<Record<string, boolean>>({});

  // Load merge history callback
  const loadHistory = useCallback(() => {
    if (entityId) {
      getMergeHistory({
        entityId,
        limit: pageSize,
        offset: currentPage * pageSize,
      });
    } else {
      getRecentMerges(recentMergesLimit);
    }
  }, [
    entityId,
    currentPage,
    pageSize,
    recentMergesLimit,
    getMergeHistory,
    getRecentMerges,
  ]);

  // Load merge history on mount and when filters change
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Check undo availability for displayed merges
  useEffect(() => {
    const checkUndoAvailability = async () => {
      const checks: Record<string, boolean> = {};

      for (const merge of displayData) {
        if (!merge.is_undone) {
          const result = await canUndoMerge(merge.id);
          checks[merge.id] = result?.can_undo ?? false;
        }
      }

      setUndoChecks(checks);
    };

    if (displayData.length > 0) {
      checkUndoAvailability();
    }
  }, [displayData, canUndoMerge]);

  return { undoChecks, loadHistory };
};
