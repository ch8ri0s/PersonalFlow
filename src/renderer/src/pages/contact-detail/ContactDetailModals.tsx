/**
 * ContactDetailModals - Modal components for contact details
 */

import React from 'react';
import { StreamlinedContactModal } from '../../components/contact/StreamlinedContactModal';
import { ContactDeleteModal } from '../../components/ContactDetail/ContactDeleteModal';
import type { Contact } from '../../types/contacts';

// Helper function to prepare contact data for editing
const prepareContactData = (contact: Contact) => ({
  firstName: contact.first_name,
  lastName: contact.last_name,
  jobTitle: contact.job_title ?? undefined,
  company: contact.company ?? undefined,
  notes: contact.notes ?? undefined,
  emails: contact.emails?.map((e: any) => ({
    value: e.email,
    isPrimary: e.is_primary,
  })),
  phones: contact.phones?.map((p: any) => ({
    value: p.phone,
    isPrimary: p.is_primary,
  })),
  linkedinUrl: contact.linkedin ?? undefined,
});

interface ContactDetailModalsProps {
  contact: Contact;
  isEditModalOpen: boolean;
  setIsEditModalOpen: (open: boolean) => void;
  deleteModal: {
    isOpen: boolean;
    contactName: string;
    isDeleting: boolean;
    hasRelatedData: boolean;
  };
  closeDeleteModal: () => void;
  confirmDelete: () => Promise<void>;
  refetchContact: () => void;
}

export const ContactDetailModals: React.FC<ContactDetailModalsProps> = ({
  contact,
  isEditModalOpen,
  setIsEditModalOpen,
  deleteModal,
  closeDeleteModal,
  confirmDelete,
  refetchContact,
}) => (
  <>
    {isEditModalOpen && (
      <StreamlinedContactModal
        open={isEditModalOpen}
        onOpenChange={(open) => setIsEditModalOpen(open)}
        onSuccess={async () => {
          await refetchContact();
        }}
        isEditMode={true}
        contactId={contact.id}
        initialData={prepareContactData(contact)}
      />
    )}

    <ContactDeleteModal
      isOpen={deleteModal.isOpen}
      contactName={deleteModal.contactName}
      isDeleting={deleteModal.isDeleting}
      hasRelatedData={deleteModal.hasRelatedData}
      onClose={closeDeleteModal}
      onConfirm={confirmDelete}
    />
  </>
);
