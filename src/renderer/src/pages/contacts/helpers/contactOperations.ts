// SPDX-License-Identifier: EUPL-1.2
import { logger } from '../../../utils/logger';

interface ContactOperationOptions {
  setSubmitting: (submitting: boolean) => void;
  setLocalError: (error: string | null) => void;
  trackFeatureUsage: (event: string, data?: any) => void;
  clearCache?: () => void;
  refetch: () => void;
  /** Tell the user a mutation failed (a toast); delete only. */
  notifyError?: (message: string) => void;
}

/**
 * Delete one contact. A failure is the caller's to show (`notifyError`) and
 * is re-thrown so the confirmation dialog stays open; it never goes into
 * `localError`, which the table renders as a failed *load*.
 */
export async function executeDeleteContact(
  contactId: string,
  deleteContact: (data: any) => Promise<void>,
  options: ContactOperationOptions
) {
  const {
    setSubmitting,
    setLocalError,
    trackFeatureUsage,
    clearCache,
    refetch,
    notifyError,
  } = options;
  try {
    setSubmitting(true);
    setLocalError(null);
    await deleteContact({
      entityType: 'contact',
      operation: 'delete',
      id: contactId,
    });
    trackFeatureUsage('contact_deleted');
    clearCache?.();
    await refetch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to delete contact';
    logger.error('Delete contact error:', err as Record<string, any>);
    notifyError?.(msg);
    throw err;
  } finally {
    setSubmitting(false);
  }
}
