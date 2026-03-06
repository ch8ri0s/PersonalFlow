// SPDX-License-Identifier: EUPL-1.2
/**
 * Notification Message Builders
 *
 * Utility functions for building notification messages for merge operations.
 * These are pure functions that take parameters and return message objects.
 */

interface MergeSuccessParams {
  entityName?: string;
  mergedCount?: number;
  canUndo?: boolean;
}

interface UndoSuccessParams {
  entityName?: string;
  restoredCount?: number;
}

interface MergeErrorParams {
  operation: 'merge' | 'undo' | 'validate' | 'preview';
  errorMessage?: string;
}

interface NotificationMessage {
  title: string;
  description?: string;
}

/**
 * Build merge success message
 */
export const buildMergeSuccessMessage = (
  params: MergeSuccessParams = {}
): NotificationMessage => {
  const { entityName, mergedCount = 1, canUndo = true } = params;

  const title = entityName
    ? `${entityName} merged successfully`
    : `${mergedCount} record${mergedCount !== 1 ? 's' : ''} merged successfully`;

  const description = canUndo
    ? 'You can undo this merge within 90 days'
    : undefined;

  return { title, description };
};

/**
 * Build merge error message
 */
export const buildMergeErrorMessage = (
  params: MergeErrorParams
): NotificationMessage => {
  const { operation, errorMessage } = params;

  const titles: Record<string, string> = {
    merge: 'Failed to merge records',
    undo: 'Failed to undo merge',
    validate: 'Merge validation failed',
    preview: 'Failed to preview merge',
  };

  const title = titles[operation] || 'Operation failed';
  const description = errorMessage || 'Please try again or contact support';

  return { title, description };
};

/**
 * Build undo success message
 */
export const buildUndoSuccessMessage = (
  params: UndoSuccessParams = {}
): NotificationMessage => {
  const { entityName, restoredCount = 1 } = params;

  const title = entityName
    ? `${entityName} restored successfully`
    : `${restoredCount} record${restoredCount !== 1 ? 's' : ''} restored`;

  const description = 'The merge has been undone';

  return { title, description };
};

/**
 * Build dismiss success message
 */
export const buildDismissSuccessMessage = (): NotificationMessage => {
  return {
    title: 'Marked as not duplicates',
    description: 'This pair will not be suggested again',
  };
};

/**
 * Build dismiss error message
 */
export const buildDismissErrorMessage = (
  errorMessage?: string
): NotificationMessage => {
  return {
    title: 'Failed to dismiss',
    description: errorMessage || 'Please try again',
  };
};
