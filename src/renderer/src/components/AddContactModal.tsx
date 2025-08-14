import React from 'react';
import { Contact } from '../types';
import UnifiedAddContactModal from './UnifiedAddContactModal';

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
    <UnifiedAddContactModal
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={async (formData) => {
        // Map UnifiedAddContactModal data to Partial<Contact>
        const mapped: Partial<Contact> = {
          first_name: formData.firstName?.trim(),
          last_name: formData.lastName?.trim(),
          email:
            formData.emails?.find((e: any) => e.isPrimary)?.value ||
            formData.emails?.[0]?.value,
          phone:
            formData.phones?.find((p: any) => p.isPrimary)?.value ||
            formData.phones?.[0]?.value,
          company: formData.company,
          job_title: formData.jobTitle,
          linkedin: formData.linkedinUrl,
          notes: formData.notes,
        };
        await onSubmit(mapped);
      }}
      loading={loading}
      mode="create"
      source="add-contact-modal"
    />
  );
};

export default AddContactModal;
