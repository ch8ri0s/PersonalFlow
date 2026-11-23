// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactsCRUD - CRUD operations for contacts
 * Extracted from useContactsLogic to reduce complexity
 */

import { useCallback, useState } from 'react';
import { Contact } from '../../types';
import { useUnifiedMutation } from '../../hooks/domain/useUnifiedData';
import { useToast } from '../../hooks/app/useToast';
import { useTranslation } from '../../hooks';
import {
  executeDeleteContact,
  executeCreateContact,
  executeUpdateContact,
} from './helpers/contactOperations';

interface UseContactsCRUDProps {
  refetch: () => void;
  clearCache: () => void;
  trackFeatureUsage: (event: string, data?: any) => void;
  setShowAddModal: (show: boolean) => void;
  setShowEditModal: (show: boolean) => void;
  setEditingContact: (contact: Contact | null) => void;
}

export function useContactsCRUD({
  refetch,
  clearCache,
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
  const toast = useToast();
  const { tContacts } = useTranslation();

  const handleDeleteContact = useCallback(
    async (contactId: string) => {
      await executeDeleteContact(contactId, deleteContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        clearCache,
        refetch,
        notifyError: () => toast.error(tContacts('deleteFailed')),
      });
    },
    [deleteContact, clearCache, refetch, trackFeatureUsage, toast, tContacts]
  );

  const handleCreateContact = useCallback(
    async (contactData: Partial<Contact>) => {
      await executeCreateContact(contactData, createContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        clearCache,
        refetch,
        setShowAddModal,
      });
    },
    [createContact, clearCache, refetch, trackFeatureUsage, setShowAddModal]
  );

  const handleUpdateContact = useCallback(
    async (contactId: string, updates: Partial<Contact>) => {
      await executeUpdateContact(contactId, updates, updateContact, {
        setSubmitting,
        setLocalError,
        trackFeatureUsage,
        clearCache,
        refetch,
        setShowEditModal,
        setEditingContact,
      });
    },
    [
      updateContact,
      clearCache,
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
