// SPDX-License-Identifier: EUPL-1.2
import { Contact } from '../../../types';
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

export async function executeCreateContact(
  contactData: Partial<Contact>,
  createContact: (data: any) => Promise<void>,
  options: ContactOperationOptions & {
    setShowAddModal: (show: boolean) => void;
  }
) {
  const {
    setSubmitting,
    setLocalError,
    trackFeatureUsage,
    refetch,
    setShowAddModal,
  } = options;
  try {
    setSubmitting(true);
    setLocalError(null);
    await createContact({
      entityType: 'contact',
      operation: 'create',
      data: contactData,
    });
    trackFeatureUsage('contact_created');
    setShowAddModal(false);
    options.clearCache?.();
    await refetch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create contact';
    logger.error('Create contact error:', err as Record<string, any>);
    setLocalError(msg);
    throw err;
  } finally {
    setSubmitting(false);
  }
}

export async function executeUpdateContact(
  contactId: string,
  updates: Partial<Contact>,
  updateContact: (data: any) => Promise<void>,
  options: ContactOperationOptions & {
    setShowEditModal: (show: boolean) => void;
    setEditingContact: (contact: Contact | null) => void;
  }
) {
  const {
    setSubmitting,
    setLocalError,
    trackFeatureUsage,
    refetch,
    setShowEditModal,
    setEditingContact,
  } = options;
  try {
    setSubmitting(true);
    setLocalError(null);
    await updateContact({
      entityType: 'contact',
      operation: 'update',
      id: contactId,
      data: updates,
    });
    trackFeatureUsage('contact_updated');
    setShowEditModal(false);
    setEditingContact(null);
    options.clearCache?.();
    await refetch();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to update contact';
    logger.error('Update contact error:', err as Record<string, any>);
    setLocalError(msg);
    throw err;
  } finally {
    setSubmitting(false);
  }
}
