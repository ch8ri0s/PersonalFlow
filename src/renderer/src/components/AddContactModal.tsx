// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Contact } from '../types';
import { ContactModal, type ContactSubmissionData } from './ContactModal';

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
  loading: _loading = false,
}) => {
  return (
    <ContactModal
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={async (submissionData: ContactSubmissionData) => {
        // Extract the contact data from the submission result
        const contactData = submissionData.streamlinedData;

        // Map ContactModal data to Partial<Contact>
        // Note: streamlinedData uses snake_case (BackendContactData format)
        const mapped: Partial<Contact> = {
          first_name: contactData.first_name?.trim(),
          last_name: contactData.last_name?.trim(),
          email:
            contactData.emails?.find((e) => e.is_primary)?.address ||
            contactData.emails?.[0]?.address,
          phone:
            contactData.phones?.find((p) => p.is_primary)?.number ||
            contactData.phones?.[0]?.number,
          company: contactData.company,
          job_title: contactData.job_title,
          linkedin: contactData.linkedin_url,
          notes: contactData.notes,
        };
        await onSubmit(mapped);
      }}
      mode="create"
    />
  );
};

export default AddContactModal;
