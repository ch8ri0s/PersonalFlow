// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactsCRUD - CRUD operations for contacts
 * Extracted from useContactsLogic to reduce complexity
 */

import { useCallback, useState } from 'react';
import { Contact } from '../../types';
import { useUnifiedMutation } from '../../hooks/domain/useUnifiedData';
import {
  executeDeleteContact,
  executeCreateContact,
  executeUpdateContact,
} from './helpers/contactOperations';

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
      await executeDeleteContact(contactId, deleteContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        refetch,
      });
    },
    [deleteContact, refetch, trackFeatureUsage]
  );

  const handleCreateContact = useCallback(
    async (contactData: Partial<Contact>) => {
      await executeCreateContact(contactData, createContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        refetch,
        setShowAddModal,
      });
    },
    [createContact, refetch, trackFeatureUsage, setShowAddModal]
  );

  const handleUpdateContact = useCallback(
    async (contactId: string, updates: Partial<Contact>) => {
      await executeUpdateContact(contactId, updates, updateContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        refetch,
        setShowEditModal,
        setEditingContact,
      });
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
