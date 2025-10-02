/**
 * Contacts Page - Refactored version
 * Main container for contact management
 */

import React from 'react';
import { VirtualizedContactTable } from '../../components/ContactTable/VirtualizedContactTable';
import { PageHeader } from '../../components/molecules/PageHeader';
import { TableCard } from '../../components/organisms/TableCard';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ContactActions } from './ContactActions';
import { ContactModals } from './ContactModals';
import { useContactsLogic } from './useContactsLogic';
import { useTranslation } from '../../hooks/useTranslation';

/**
 * Contacts Page Component
 * Reduced from 564 lines to ~70 lines
 * Business logic extracted to useContactsLogic hook
 */
export const ContactsPage: React.FC = () => {
  const { tContacts } = useTranslation();
  const contactsLogic = useContactsLogic();
  const {
    contacts,
    loading,
    error,
    submitting,
    localError,
    handleAddContact,
    handleEditContact,
    handleDeleteContact,
    handleExport,
    handleImport,
    refetch,
  } = contactsLogic;

  if (loading && (!contacts || !contacts.length)) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <ErrorMessage message={error.message} onRetry={refetch} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={tContacts('title')}
        subtitle={tContacts('subtitle')}
        actions={
          <ContactActions
            onAddContact={handleAddContact}
            onExport={handleExport}
            onImport={handleImport}
            disabled={submitting}
          />
        }
      />
      <div className="flex-1 overflow-hidden p-6">
        <TableCard title={`${tContacts('allContacts')} (${contacts.length})`}>
          <VirtualizedContactTable
            contacts={contacts}
            onEdit={handleEditContact}
            onDelete={handleDeleteContact}
            loading={loading}
            error={localError}
          />
        </TableCard>
      </div>
      <ContactModals {...contactsLogic} />
    </div>
  );
};

export default ContactsPage;
