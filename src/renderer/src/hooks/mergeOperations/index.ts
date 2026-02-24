// SPDX-License-Identifier: EUPL-1.2
// Merge Operations Hooks - Deduplication and merge functionality

// Individual operation hooks
export { useMergePreview } from './useMergePreview';
export { useMergeExecution } from './useMergeExecution';
export { useMergeUndo } from './useMergeUndo';
export { useMergeHistory } from './useMergeHistory';
export { useMergeSnapshots } from './useMergeSnapshots';
export { useMergeNotifications } from './useMergeNotifications';
export type {
  UseMergeNotificationsReturn,
  MergeSuccessParams,
} from './useMergeNotifications';

// Composite hook (facade)
export { useMergeOperations } from './useMergeOperations';
export type { UseMergeOperationsReturn } from './useMergeOperations';

// Types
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
