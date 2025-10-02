/**
 * useContactsCRUD - CRUD operations for contacts
 * Extracted from useContactsLogic to reduce complexity
 */

import { useCallback, useState } from 'react';
import { Contact } from '../../types';
import { useUnifiedMutation } from '../../hooks/useUnifiedData';
import { logger } from '../../utils/logger';

interface UseContactsCRUDProps {
  refetch: () => void;
  trackFeatureUsage: (event: string, data?: any) => void;
  setShowAddModal: (show: boolean) => void;
  setShowEditModal: (show: boolean) => void;
  setEditingContact: (contact: Contact | null) => void;
}

export function useContactsCRUD({
  refetch,
  trackFeatureUsage,
  setShowAddModal,
  setShowEditModal,
  setEditingContact,
}: UseContactsCRUDProps) {
  const { mutate: createContact } = useUnifiedMutation();
  const { mutate: updateContact } = useUnifiedMutation();
  const { mutate: deleteContact } = useUnifiedMutation();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleDeleteContact = useCallback(
    async (contactId: string) => {
      try {
        setSubmitting(true);
        setLocalError(null);
        await deleteContact({
          entityType: 'contact',
          operation: 'delete',
          id: contactId,
        });
        trackFeatureUsage('contact_deleted');
        await refetch();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete contact';
        logger.error('Delete contact error:', err as Record<string, any>);
        setLocalError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [deleteContact, refetch, trackFeatureUsage]
  );

  const handleCreateContact = useCallback(
    async (contactData: Partial<Contact>) => {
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
        await refetch();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create contact';
        logger.error('Create contact error:', err as Record<string, any>);
        setLocalError(msg);
        throw err;
      } finally {
        setSubmitting(false);
      }
    },
    [createContact, refetch, trackFeatureUsage, setShowAddModal]
  );

  const handleUpdateContact = useCallback(
    async (contactId: string, updates: Partial<Contact>) => {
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
        await refetch();
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update contact';
        logger.error('Update contact error:', err as Record<string, any>);
        setLocalError(msg);
        throw err;
      } finally {
        setSubmitting(false);
      }
    },
    [
      updateContact,
      refetch,
      trackFeatureUsage,
      setShowEditModal,
      setEditingContact,
    ]
  );

  return {
    submitting,
    localError,
    handleDeleteContact,
    handleCreateContact,
    handleUpdateContact,
  };
}
