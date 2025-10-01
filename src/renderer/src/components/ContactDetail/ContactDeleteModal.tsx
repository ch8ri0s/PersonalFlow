/**
 * Contact Delete Modal Component
 * Handles contact deletion with confirmation
 */

import React from 'react';
import ConfirmationModal from '../../ui/ConfirmationModal';

interface ContactDeleteModalProps {
  isOpen: boolean;
  contactName: string;
  isDeleting: boolean;
  hasRelatedData: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const ContactDeleteModal: React.FC<ContactDeleteModalProps> = ({
  isOpen,
  contactName,
  isDeleting,
  hasRelatedData,
  onClose,
  onConfirm,
}) => {
  if (!isOpen) {
    return null;
  }

  const getDeleteMessage = () => {
    if (hasRelatedData) {
      return (
        <>
          <p>
            Are you sure you want to delete <strong>{contactName}</strong>?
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
        Are you sure you want to delete <strong>{contactName}</strong>?
      </p>
    );
  };

  return (
    <ConfirmationModal
      isOpen={isOpen}
      title="Delete Contact"
      message={getDeleteMessage()}
      confirmText="Delete Contact"
      cancelText="Cancel"
      onConfirm={onConfirm}
      onClose={onClose}
      variant="danger"
      isLoading={isDeleting}
      loadingText="Deleting..."
    />
  );
};

export default ContactDeleteModal;
