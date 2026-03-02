// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { Contact, ContactUpdateResponse } from '../../../types/contacts';
import { logger } from '../../../utils/logger';

interface UseContactTableActionsProps {
  onUpdateContact?: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ContactUpdateResponse>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  onEnhanceContact?: (contactId: string) => void;
}

interface UseContactTableActionsReturn {
  // Update actions
  updateContactField: (
    contactId: string,
    field: string,
    value: string
  ) => Promise<void>;

  // Delete actions
  deleteContact: (contact: Contact) => void;
  confirmDeleteContact: (contact: Contact) => Promise<void>;

  // Enhancement actions
  enhanceContact: (contactId: string) => void;

  // Bulk actions
  deleteBulkContacts: (contactIds: string[]) => Promise<void>;

  // State
  isUpdating: Record<string, boolean>;
  updateErrors: Record<string, string>;
  deleteModalContact: Contact | null;
  setDeleteModalContact: (contact: Contact | null) => void;
}

export const useContactTableActions = ({
  onUpdateContact,
  onDeleteContact,
  onEnhanceContact,
}: UseContactTableActionsProps): UseContactTableActionsReturn => {
  const [isUpdating, setIsUpdating] = useState<Record<string, boolean>>({});
  const [updateErrors, setUpdateErrors] = useState<Record<string, string>>({});
  const [deleteModalContact, setDeleteModalContact] = useState<Contact | null>(
    null
  );

  // Update a contact field
  const updateContactField = useCallback(
    async (contactId: string, field: string, value: string) => {
      if (!onUpdateContact) {
        logger.warn('onUpdateContact not provided');
        return;
      }

      // Reject empty or whitespace-only values
      if (!value || value.trim() === '') {
        throw new Error('Value cannot be empty');
      }

      const updateKey = `${contactId}-${field}`;
      setIsUpdating((prev) => ({ ...prev, [updateKey]: true }));
      setUpdateErrors((prev) => {
        const next = { ...prev };
        delete next[updateKey];
        return next;
      });

      try {
        // Handle special fields that need to be updated differently
        let updateData: Partial<Contact> = {};

        if (field === 'email') {
          // For email, update the primary email
          updateData = {
            emails: [
              {
                id: '', // Will be handled by backend
                contactId: contactId,
                email: value,
                type: 'work' as const,
                isPrimary: true,
                createdAt: new Date().toISOString(),
              },
            ],
          };
        } else if (field === 'phone') {
          // For phone, update the primary phone
          updateData = {
            phones: [
              {
                id: '', // Will be handled by backend
                contactId: contactId,
                phone: value,
                type: 'work' as const,
                isPrimary: true,
                isWhatsapp: false,
                createdAt: new Date().toISOString(),
              },
            ],
          };
        } else {
          // For other fields, update directly
          updateData = { [field]: value };
        }

        const response = await onUpdateContact(contactId, updateData);

        if (!response.success) {
          throw new Error(response.error || 'Failed to update contact');
        }

        logger.debug('Contact field updated successfully', {
          contactId,
          field,
          value,
        });
      } catch (error) {
        logger.error('Failed to update contact field', {
          contactId,
          field,
          value,
          error,
        });
        setUpdateErrors((prev) => ({
          ...prev,
          [updateKey]: error instanceof Error ? error.message : 'Update failed',
        }));
        throw error;
      } finally {
        setIsUpdating((prev) => {
          const next = { ...prev };
          delete next[updateKey];
          return next;
        });
      }
    },
    [onUpdateContact]
  );

  // Delete a contact (shows confirmation modal)
  const deleteContact = useCallback((contact: Contact) => {
    setDeleteModalContact(contact);
  }, []);

  // Confirm and execute contact deletion
  const confirmDeleteContact = useCallback(
    async (contact: Contact) => {
      if (!onDeleteContact) {
        logger.warn('onDeleteContact not provided');
        return;
      }

      try {
        await onDeleteContact(contact.id);
        logger.debug('Contact deleted successfully', { contactId: contact.id });
        setDeleteModalContact(null);
      } catch (error) {
        logger.error('Failed to delete contact', {
          contactId: contact.id,
          error,
        });
        throw error;
      }
    },
    [onDeleteContact]
  );

  // Enhance a contact with AI
  const enhanceContact = useCallback(
    (contactId: string) => {
      if (!onEnhanceContact) {
        logger.warn('onEnhanceContact not provided');
        return;
      }

      logger.debug('Enhancing contact', { contactId });
      onEnhanceContact(contactId);
    },
    [onEnhanceContact]
  );

  // Delete multiple contacts
  const deleteBulkContacts = useCallback(
    async (contactIds: string[]) => {
      if (!onDeleteContact) {
        logger.warn('onDeleteContact not provided');
        return;
      }

      logger.debug('Deleting multiple contacts', { count: contactIds.length });

      const errors: string[] = [];
      for (const contactId of contactIds) {
        try {
          await onDeleteContact(contactId);
        } catch (error) {
          logger.error('Failed to delete contact in bulk operation', {
            contactId,
            error,
          });
          errors.push(contactId);
        }
      }

      if (errors.length > 0) {
        throw new Error(`Failed to delete ${errors.length} contact(s)`);
      }

      logger.debug('Bulk deletion completed', {
        total: contactIds.length,
        failed: errors.length,
      });
    },
    [onDeleteContact]
  );

  return {
    // Update actions
    updateContactField,

    // Delete actions
    deleteContact,
    confirmDeleteContact,

    // Enhancement actions
    enhanceContact,

    // Bulk actions
    deleteBulkContacts,

    // State
    isUpdating,
    updateErrors,
    deleteModalContact,
    setDeleteModalContact,
  };
};
