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
import { useTranslation } from '../../hooks';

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
  } = contactsLogic;

  if (loading && (!contacts || !contacts.length)) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="page-contacts-loading"
      >
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex h-full items-center justify-center"
        data-testid="page-contacts-error"
      >
        <ErrorMessage message={error.message} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col" data-testid="page-contacts">
      <PageHeader
        title={tContacts('title')}
        description={tContacts('subtitle')}
        actions={
          <ContactActions
            onAddContact={handleAddContact}
            onExport={handleExport}
            disabled={submitting}
          />
        }
        data-testid="page-contacts-header"
      />
      <div
        className="flex-1 overflow-hidden p-6"
        data-testid="page-contacts-content"
      >
        <TableCard
          title={`${tContacts('allContacts')} (${contacts?.length ?? 0})`}
          data-testid="page-contacts-table-card"
        >
          <VirtualizedContactTable
            contacts={contacts ?? []}
            onEditContact={handleEditContact}
            onDeleteContact={handleDeleteContact}
            isLoading={loading}
            error={localError}
            data-testid="page-contacts-table"
          />
        </TableCard>
      </div>
      <ContactModals {...contactsLogic} />
    </div>
  );
};

export default ContactsPage;
