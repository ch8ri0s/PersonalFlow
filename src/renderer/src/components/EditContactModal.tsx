import React from 'react';
import { Contact } from '../types';
import ContactModal from './ContactModal';

// Types for both prop interfaces to support backward compatibility
type LegacyEditContactModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void> | void;
  contact: Contact | null;
};

type NewEditContactModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: Partial<Contact>) => Promise<void>;
  contact: Contact | null;
  loading?: boolean;
};

// Support both old and new prop interfaces
type EditContactModalProps = LegacyEditContactModalProps | NewEditContactModalProps;

function isLegacyProps(props: EditContactModalProps): props is LegacyEditContactModalProps {
  return 'isOpen' in props && 'onClose' in props;
}

export const EditContactModal: React.FC<EditContactModalProps> = (props) => {
  if (isLegacyProps(props)) {
    // Legacy interface - convert to new interface
    const { isOpen, onClose, onSubmit, contact } = props;
    
    const handleSubmit = async (data: Partial<Contact>) => {
      await onSubmit(data);
    };

    return (
      <ContactModal
        open={isOpen}
        onOpenChange={(open) => !open && onClose()}
        onSubmit={handleSubmit}
        contact={contact}
        title={contact ? "Update Contact" : "Add Contact"}
      />
    );
  } else {
    // New interface
    const { open, onOpenChange, onSubmit, contact, loading } = props;
    
    return (
      <ContactModal
        open={open}
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
        loading={loading}
        contact={contact}
        title={contact ? "Update Contact" : "Add Contact"}
      />
    );
  }
};

export default EditContactModal;