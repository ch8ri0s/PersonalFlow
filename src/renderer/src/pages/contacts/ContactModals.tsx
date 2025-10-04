import React from 'react';
import { ContactModal } from '../../components/ContactModal';
import { StreamlinedContactModal } from '../../components/contact/StreamlinedContactModal';
import { Contact } from '../../types';

interface ContactModalsProps {
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;
  submitting: boolean;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
}

export const ContactModals: React.FC<ContactModalsProps> = ({
  showAddModal,
  showEditModal,
  editingContact,
  submitting,
  onCloseModals,
  onCreateContact,
  onUpdateContact,
}) => (
  <>
    {showAddModal && (
      <ContactModal
        mode="create"
        open={showAddModal}
        onOpenChange={(open) => !open && onCloseModals()}
        onSubmit={onCreateContact}
        initialData={{}}
        initialStep={1}
      />
    )}
    {showEditModal && editingContact && (
      <StreamlinedContactModal
        open={showEditModal}
        onOpenChange={(open) => !open && onCloseModals()}
        contactId={editingContact.id}
        isEditMode={true}
        initialData={{
          firstName: editingContact.first_name,
          lastName: editingContact.last_name,
          jobTitle: editingContact.job_title ?? undefined,
          company: editingContact.company ?? undefined,
          notes: editingContact.notes ?? undefined,
          emails: editingContact.emails?.map((e: any) => ({
            value: e.email,
            isPrimary: e.is_primary,
          })),
          phones: editingContact.phones?.map((p: any) => ({
            value: p.phone,
            isPrimary: p.is_primary,
          })),
          linkedinUrl: editingContact.linkedin ?? undefined,
        }}
        onSuccess={() => onCloseModals()}
      />
    )}
  </>
);
