import React from 'react';
import { Contact } from '../types';
import { ContactModal } from './ContactModal';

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
      onSubmit={async (workflowData) => {
        // The new ContactModal handles the entire workflow
        // Extract the contact data from the workflow result
        const contactData = workflowData.information || workflowData;
        
        // Map ContactModal data to Partial<Contact>
        const mapped: Partial<Contact> = {
          first_name: contactData.firstName?.trim(),
          last_name: contactData.lastName?.trim(),
          email:
            contactData.emails?.find((e: any) => e.isPrimary)?.value ||
            contactData.emails?.[0]?.value,
          phone:
            contactData.phones?.find((p: any) => p.isPrimary)?.value ||
            contactData.phones?.[0]?.value,
          company: contactData.company,
          job_title: contactData.jobTitle,
          linkedin: contactData.linkedinUrl,
          notes: contactData.notes,
        };
        await onSubmit(mapped);
      }}
      mode="create"
      initialStep={1}
    />
  );
};

export default AddContactModal;
