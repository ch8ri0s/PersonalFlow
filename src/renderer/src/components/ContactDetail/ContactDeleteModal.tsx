/**
 * Contact Delete Modal Component
 * Handles contact deletion with confirmation
 */

import React from 'react';
import ConfirmationModal from '../../ui/ConfirmationModal';
import type { Contact } from '../../types/contacts';

interface DeleteModalState {
  isOpen: boolean;
  contact: Contact | null;
  contactName: string;
  isDeleting: boolean;
  hasRelatedData: boolean;
}

interface ContactDeleteModalProps {
  deleteModal: DeleteModalState;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const ContactDeleteModal: React.FC<ContactDeleteModalProps> = ({
  deleteModal,
  onClose,
  onConfirm,
}) => {
  if (!deleteModal.isOpen || !deleteModal.contact) {
    return null;
  }

  const getDeleteMessage = () => {
    if (deleteModal.hasRelatedData) {
      return (
        <>
          <p>
            Are you sure you want to delete{' '}
            <strong>{deleteModal.contactName}</strong>?
          </p>
          <p className="text-sm text-orange-600 dark:text-orange-400 mt-2">
            ⚠️ This contact has related data (notes, reminders, or
            relationships) that will also be deleted.
          </p>
        </>
      );
    }

    return (
      <p>
        Are you sure you want to delete{' '}
        <strong>{deleteModal.contactName}</strong>?
      </p>
    );
  };

  return (
    <ConfirmationModal
      isOpen={deleteModal.isOpen}
      title="Delete Contact"
      message={getDeleteMessage()}
      confirmText="Delete Contact"
      cancelText="Cancel"
      onConfirm={onConfirm}
      onClose={onClose}
      variant="danger"
      isLoading={deleteModal.isDeleting}
      loadingText="Deleting..."
    />
  );
};

export default ContactDeleteModal;
