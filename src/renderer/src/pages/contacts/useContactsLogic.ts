/**
 * useContactsLogic - Business logic hook for Contacts page
 * Manages contact state, CRUD operations, and modal handling
 */

import { useState, useCallback } from 'react';
import { Contact } from '../../types';
import { useContacts } from '../../hooks/useUnifiedData';
import { useAnalytics } from '../../hooks/useAnalytics';
import { useContactsCRUD } from './useContactsCRUD';
import { logger } from '../../utils/logger';

export interface UseContactsLogicReturn {
  // Data
  contacts: Contact[];
  loading: boolean;
  error: any;
  submitting: boolean;
  localError: string | null;

  // Modal state
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;

  // Handlers
  handleAddContact: () => void;
  handleEditContact: (contact: Contact) => void;
  handleDeleteContact: (contactId: string) => Promise<void>;
  handleCreateContact: (contactData: Partial<Contact>) => Promise<void>;
  handleUpdateContact: (
    contactId: string,
    updates: Partial<Contact>
  ) => Promise<void>;
  handleCloseModals: () => void;
  handleExport: () => Promise<void>;
  handleImport: (file: File) => Promise<void>;
  refetch: () => void;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
}

// Helper function for export
async function exportContacts(): Promise<void> {
  const response = await window.kg.invoke('contact:export', {});
  if (!response.success) {
    throw new Error(response.error || 'Export failed');
  }
  logger.info('Contacts exported successfully');
}

// Helper function for import
async function importContacts(file: File): Promise<number> {
  const fileContent = await file.text();
  const response = await window.kg.invoke('contact:import', {
    data: fileContent,
    format: file.name.endsWith('.csv') ? 'csv' : 'json',
  });

  if (!response.success) {
    throw new Error(response.error || 'Import failed');
  }

  const imported = response.data.imported;
  logger.info(`Imported ${imported} contacts`);
  return imported;
}

export function useContactsLogic(): UseContactsLogicReturn {
  const { data: contacts = [], loading, error, refetch } = useContacts();
  const { trackFeatureUsage } = useAnalytics();

  // Modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);

  // CRUD operations
  const {
    submitting,
    localError,
    handleDeleteContact,
    handleCreateContact,
    handleUpdateContact,
  } = useContactsCRUD({
    refetch,
    trackFeatureUsage,
    setShowAddModal,
    setShowEditModal,
    setEditingContact,
  });

  const handleAddContact = useCallback(() => {
    setShowAddModal(true);
    trackFeatureUsage('contact_add_modal_opened');
  }, [trackFeatureUsage]);

  const handleEditContact = useCallback(
    (contact: Contact) => {
      setEditingContact(contact);
      setShowEditModal(true);
      trackFeatureUsage('contact_edit_modal_opened');
    },
    [trackFeatureUsage]
  );

  const handleCloseModals = useCallback(() => {
    setShowAddModal(false);
    setShowEditModal(false);
    setEditingContact(null);
  }, []);

  const handleExport = useCallback(async () => {
    try {
      trackFeatureUsage('contacts_exported');
      await exportContacts();
    } catch (err) {
      logger.error('Export error:', err as Record<string, any>);
    }
  }, [trackFeatureUsage]);

  const handleImport = useCallback(
    async (file: File) => {
      try {
        trackFeatureUsage('contacts_import_started');
        const count = await importContacts(file);
        trackFeatureUsage('contacts_imported', { count });
        await refetch();
      } catch (err) {
        logger.error('Import error:', err as Record<string, any>);
      }
    },
    [refetch, trackFeatureUsage]
  );

  return {
    contacts,
    loading,
    error,
    submitting,
    localError,
    showAddModal,
    showEditModal,
    editingContact,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleCreateContact,
    handleUpdateContact,
    handleCloseModals,
    handleExport,
    handleImport,
    refetch,
    onCloseModals: handleCloseModals,
    onCreateContact: handleCreateContact,
    onUpdateContact: handleUpdateContact,
  };
}
