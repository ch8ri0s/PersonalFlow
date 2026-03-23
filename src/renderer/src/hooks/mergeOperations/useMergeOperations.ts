// SPDX-License-Identifier: EUPL-1.2
/**
 * useMergeOperations Hook
 *
 * Composable hook that combines all merge operation sub-hooks.
 * Provides a unified interface for merge preview, execution, undo, history, and snapshots.
 */

import { useCallback } from 'react';
import { useMergePreview } from './useMergePreview';
import { useMergeExecution } from './useMergeExecution';
import { useMergeUndo } from './useMergeUndo';
import { useMergeHistory } from './useMergeHistory';
import { useMergeSnapshots } from './useMergeSnapshots';
import type {
  MergePreview,
  MergeResult,
  ValidationResult,
  CanUndoResult,
  UndoResult,
  MergeHistory,
  ContactSnapshot,
  PreviewMergeParams,
  ExecuteMergeParams,
  ValidateMergeParams,
  GetHistoryParams,
  CreateSnapshotParams,
} from './types';

export interface UseMergeOperationsReturn {
  // State
  mergePreview: MergePreview | null;
  mergeHistory: MergeHistory[];
  recentMerges: MergeHistory[];
  snapshots: ContactSnapshot[];
  validationResult: ValidationResult | null;
  isLoading: boolean;
  error: string | null;
  totalCount: number;
  hasMore: boolean;

  // Actions
  previewMerge: (params: PreviewMergeParams) => Promise<MergePreview | null>;
  executeMerge: (params: ExecuteMergeParams) => Promise<MergeResult | null>;
  validateMerge: (
    params: ValidateMergeParams
  ) => Promise<ValidationResult | null>;
  undoMerge: (mergeId: string) => Promise<UndoResult | null>;
  canUndoMerge: (mergeId: string) => Promise<CanUndoResult | null>;
  getMergeHistory: (params?: GetHistoryParams) => Promise<void>;
  getRecentMerges: (limit?: number) => Promise<void>;
  createSnapshot: (
    params: CreateSnapshotParams
  ) => Promise<ContactSnapshot | null>;
  getSnapshots: (entityId: string) => Promise<void>;
  restoreFromSnapshot: (snapshotId: string) => Promise<any | null>;
  clearError: () => void;
  clearPreview: () => void;
}

export const useMergeOperations = (): UseMergeOperationsReturn => {
  // Compose sub-hooks
  const preview = useMergePreview();
  const execution = useMergeExecution(preview.clearPreview);
  const undo = useMergeUndo();
  const history = useMergeHistory();
  const snapshotsHook = useMergeSnapshots();

  // Combine loading states
  const isLoading =
    preview.isLoading ||
    execution.isLoading ||
    undo.isLoading ||
    history.isLoading ||
    snapshotsHook.isLoading;

  // Get first error from any sub-hook
  const error =
    preview.error ||
    execution.error ||
    undo.error ||
    history.error ||
    snapshotsHook.error;

  // Clear all errors
  const clearError = useCallback(() => {
    preview.clearError();
    execution.clearError();
    undo.clearError();
    history.clearError();
    snapshotsHook.clearError();
  }, [preview, execution, undo, history, snapshotsHook]);

  return {
    // State
    mergePreview: preview.mergePreview,
    mergeHistory: history.mergeHistory,
    recentMerges: history.recentMerges,
    snapshots: snapshotsHook.snapshots,
    validationResult: preview.validationResult,
    isLoading,
    error,
    totalCount: history.totalCount,
    hasMore: history.hasMore,

    // Actions
    previewMerge: preview.previewMerge,
    executeMerge: execution.executeMerge,
    validateMerge: preview.validateMerge,
    undoMerge: undo.undoMerge,
    canUndoMerge: undo.canUndoMerge,
    getMergeHistory: history.getMergeHistory,
    getRecentMerges: history.getRecentMerges,
    createSnapshot: snapshotsHook.createSnapshot,
    getSnapshots: snapshotsHook.getSnapshots,
    restoreFromSnapshot: snapshotsHook.restoreFromSnapshot,
    clearError,
    clearPreview: preview.clearPreview,
  };
};

// Re-export types for convenience
export type {
  MergePreview,
  MergeResult,
  ValidationResult,
  CanUndoResult,
  UndoResult,
  MergeHistory,
  ContactSnapshot,
  PreviewMergeParams,
  ExecuteMergeParams,
  ValidateMergeParams,
  GetHistoryParams,
  CreateSnapshotParams,
} from './types';
