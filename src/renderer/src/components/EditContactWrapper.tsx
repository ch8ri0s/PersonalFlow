// src/renderer/src/components/EditContactWrapper.tsx
import React from 'react';
import { EditContactModal as OriginalEditContactModal } from './EditContactModal';
import { Contact } from '../types';

interface EditContactWrapperProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  contact: Contact | null;
}

export const EditContactModal: React.FC<EditContactWrapperProps> = ({
  isOpen,
  onClose,
  onSubmit,
  contact
}) => {
  // Convert between the different props interfaces
  const handleSubmit = async (data: any) => {
    await onSubmit(data);
  };

  return (
    <OriginalEditContactModal
      open={isOpen}
      onOpenChange={(open: boolean) => {
        if (!open) onClose();
      }}
      onSubmit={handleSubmit}
      contact={contact}
    />
  );
};
