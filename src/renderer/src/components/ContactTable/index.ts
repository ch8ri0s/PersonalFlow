// SPDX-License-Identifier: EUPL-1.2
// Export hooks for external use
export { useContactTableActions } from './hooks/useContactTableActions';

// Re-export shared EditableCell for backwards compatibility
// Prefer importing from '../shared/EditableCell' directly for new code
export { EditableCell } from '../shared/EditableCell';

// Export bulk action components (Story 1.13)
export { BulkActionsToolbar } from './BulkActionsToolbar';
export { BulkDeleteDialog } from './BulkDeleteDialog';
export { BulkAddTagsDialog } from './BulkAddTagsDialog';
export { BulkRemoveTagsDialog } from './BulkRemoveTagsDialog';
export { BulkExportDialog } from './BulkExportDialog';
export type { ExportFormat } from './BulkExportDialog';
export type { TagOperation } from './BulkAddTagsDialog';
