// SPDX-License-Identifier: EUPL-1.2
/**
 * Undo action behind the merge success toast's Undo button.
 *
 * Undoes the merge, then shows the same "N record(s) restored" toast as Merge
 * History and calls `onUndone` so the caller can reload. A failed undo shows
 * the undo error instead and does not call `onUndone`.
 */

import type { useToast } from '../../hooks';
import type { useMergeUndo } from '../../hooks/mergeOperations/useMergeUndo';
import {
  buildMergeErrorMessage,
  buildUndoSuccessMessage,
  UNDO_SUCCESS_CONFIG,
  getMergeErrorConfig,
} from './helpers';

interface RunMergeUndoFromToastOptions {
  toast: ReturnType<typeof useToast>;
  undoMerge: ReturnType<typeof useMergeUndo>['undoMerge'];
  mergeHistoryId: string;
  onUndone: () => void;
}

export async function runMergeUndoFromToast({
  toast,
  undoMerge,
  mergeHistoryId,
  onUndone,
}: RunMergeUndoFromToastOptions): Promise<void> {
  const result = await undoMerge(mergeHistoryId);
  if (!result) {
    const { title, description } = buildMergeErrorMessage({
      operation: 'undo',
    });
    toast.error(title, { description, ...getMergeErrorConfig('undo') });
    return;
  }
  const undone = buildUndoSuccessMessage({
    restoredCount: result.restored_entities?.length,
  });
  toast.success(undone.title, {
    description: undone.description,
    ...UNDO_SUCCESS_CONFIG,
  });
  onUndone();
}
