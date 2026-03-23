// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect } from 'react';
import {
  MergeHistoryView,
  UndoConfirmationDialog,
} from '../components/DuplicateManagement';
import type { MergeHistory as MergeHistoryType } from '../../../contracts/dedup/merge-operations.contract';
import { useMergeOperations } from '../hooks';
import { useMergeNotifications } from '../components/DuplicateManagement/useMergeNotifications';
import { useMergeUndo } from '../hooks/mergeOperations/useMergeUndo';

/**
 * MergeHistory page - View and manage merge operation history
 *
 * Features:
 * - View recent merge operations across all entities
 * - Undo merges within the allowed time window
 * - Filter by merge status
 */
const MergeHistory: React.FC = () => {
  const [selectedMerge, setSelectedMerge] = useState<MergeHistoryType | null>(
    null
  );
  const [showUndoDialog, setShowUndoDialog] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [modifiedFields, setModifiedFields] = useState<string[] | undefined>();
  const [hasModifications, setHasModifications] = useState(false);

  const { undoMerge, isLoading: isUndoing } = useMergeOperations();
  const { canUndoMerge } = useMergeUndo();
  const notifications = useMergeNotifications();

  // Check for post-merge modifications when dialog opens
  useEffect(() => {
    if (showUndoDialog && selectedMerge) {
      canUndoMerge(selectedMerge.id).then((result) => {
        if (result) {
          setHasModifications(result.has_modifications || false);
          setModifiedFields(result.modified_fields);
        }
      });
    } else {
      setHasModifications(false);
      setModifiedFields(undefined);
    }
  }, [showUndoDialog, selectedMerge, canUndoMerge]);

  const handleUndoRequest = useCallback((mergeId: string) => {
    // Find the merge by ID from the history
    // The MergeHistoryView passes the ID, we need to get the full merge object
    // For now, we'll open the dialog with just the ID
    setSelectedMerge((prev) => {
      if (prev?.id === mergeId) {
        setShowUndoDialog(true);
        return prev;
      }
      return prev;
    });
  }, []);

  const handleSelectMerge = useCallback((merge: MergeHistoryType) => {
    setSelectedMerge(merge);
    if (!merge.is_undone) {
      setShowUndoDialog(true);
    }
  }, []);

  const handleConfirmUndo = useCallback(
    async (mergeId: string, _reason?: string) => {
      try {
        // Note: reason parameter is captured in UndoConfirmationDialog but
        // the current undoMerge API doesn't support it yet
        const result = await undoMerge(mergeId);

        if (result) {
          notifications.showUndoSuccess({
            restoredCount: result.restored_entities?.length || 0,
          });
          setShowUndoDialog(false);
          setSelectedMerge(null);
          // Trigger list refresh
          setRefreshKey((prev) => prev + 1);
        } else {
          notifications.showMergeError({
            operation: 'undo',
            errorMessage: 'Failed to undo merge',
          });
        }
      } catch (err) {
        notifications.showMergeError({
          operation: 'undo',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    },
    [undoMerge, notifications]
  );

  const handleCancelUndo = useCallback(() => {
    setShowUndoDialog(false);
    setSelectedMerge(null);
  }, []);

  return (
    <div
      className="p-6 max-w-7xl mx-auto"
      data-testid="merge-history-page-container"
    >
      <MergeHistoryView
        key={refreshKey}
        onUndoRequest={handleUndoRequest}
        onSelectMerge={handleSelectMerge}
      />

      <UndoConfirmationDialog
        open={showUndoDialog}
        merge={selectedMerge}
        isUndoing={isUndoing}
        hasModifications={hasModifications}
        modifiedFields={modifiedFields}
        onConfirm={handleConfirmUndo}
        onCancel={handleCancelUndo}
      />
    </div>
  );
};

export default MergeHistory;
