import React from 'react';
import UnifiedAddContactModal from '../../components/UnifiedAddContactModal';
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
      <UnifiedAddContactModal
        open={showAddModal}
        onClose={onCloseModals}
        onSubmit={onCreateContact}
        isSubmitting={submitting}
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
