import React from 'react';
import { Contact } from '../types';
import ContactModal from './ContactModal';

interface AddContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: Partial<Contact>) => Promise<void>;
  loading?: boolean;
}

export const AddContactModal: React.FC<AddContactModalProps> = ({
  open,
  onOpenChange,
  onSubmit,
  loading = false,
}) => {
  return (
    <ContactModal
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={onSubmit}
      loading={loading}
      contact={null} // null indicates add mode
      title="Add New Contact"
    />
  );
};

export default AddContactModal;
