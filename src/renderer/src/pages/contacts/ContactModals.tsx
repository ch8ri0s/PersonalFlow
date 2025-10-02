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
        contact={editingContact}
        onClose={onCloseModals}
        onSubmit={(data) => onUpdateContact(editingContact.id, data)}
        isSubmitting={submitting}
      />
    )}
  </>
);
