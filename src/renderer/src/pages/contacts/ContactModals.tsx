// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback } from 'react';
import {
  ContactModal,
  type ContactSubmissionData,
} from '../../components/ContactModal';
import { Contact } from '../../types';
import type { ContactFormData } from '../../components/ContactModal/types';
import { mapContactToModalData } from './helpers/contactDataMapper';
import { logger } from '../../utils/logger';

/** Convert nullable Contact fields to a clean Partial<ContactFormData> */
function toFormData(contact: Partial<Contact>): Partial<ContactFormData> {
  const result: Partial<ContactFormData> = {};
  if (contact.firstName) result.firstName = contact.firstName;
  if (contact.lastName) result.lastName = contact.lastName;
  if (contact.jobTitle) result.jobTitle = contact.jobTitle;
  if (contact.companyName ?? contact.company) {
    result.companyName = (contact.companyName ?? contact.company) as string;
  }
  if (contact.notes) result.notes = contact.notes;
  if (contact.linkedinUrl) result.linkedinUrl = contact.linkedinUrl;
  return result;
}

interface ContactModalsProps {
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;
  submitting: boolean;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
  refetch?: () => void;
  /** Initial data for contact creation (from search-to-create flow) */
  initialContactData?: Partial<Contact>;
}

export const ContactModals: React.FC<ContactModalsProps> = ({
  showAddModal,
  showEditModal,
  editingContact,
  submitting: _submitting,
  onCloseModals,
  onCreateContact: _onCreateContact,
  onUpdateContact: _onUpdateContact,
  refetch,
  initialContactData,
}) => {
  const handleEditSubmit = useCallback(
    async (_submissionData: ContactSubmissionData) => {
      onCloseModals();
    },
    [onCloseModals]
  );

  // FormVariant already creates the contact via useStreamlinedWorkflow.createContact()
  // This callback is called AFTER the workflow succeeds — just refresh and close
  const handleCreateSubmit = useCallback(
    async (_data: ContactSubmissionData) => {
      logger.debug(
        'ContactModals: Contact created by workflow hook, refreshing list'
      );
      refetch?.();
      onCloseModals();
    },
    [onCloseModals, refetch]
  );

  return (
    <>
      {showAddModal && (
        <ContactModal
          mode="create"
          open={showAddModal}
          onOpenChange={(open) => !open && onCloseModals()}
          onSubmit={handleCreateSubmit}
          initialData={initialContactData ? toFormData(initialContactData) : {}}
        />
      )}
      {showEditModal && editingContact && (
        <ContactModal
          mode="update"
          open={showEditModal}
          onOpenChange={(open) => !open && onCloseModals()}
          contactId={editingContact.id}
          displayMode="simple"
          initialData={mapContactToModalData(editingContact)}
          onSubmit={handleEditSubmit}
        />
      )}
    </>
  );
};
