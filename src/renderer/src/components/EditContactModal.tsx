import React from 'react';
import { Contact } from '../types';
import { ContactModal } from './ContactModal';
import { logger } from '../utils/logger';

// Clean unified interface - no legacy support
interface EditContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: Partial<Contact>) => Promise<void>;
  contact: Contact | null;
  loading?: boolean;
}

// Convert Contact to ContactModal format
function contactToModalData(contact: Contact | null): any {
  logger.debug('Converting contact to modal data', {
    contact,
    hasContact: !!contact,
    contactKeys: contact ? Object.keys(contact) : [],
    firstName: contact?.first_name,
    lastName: contact?.last_name,
    emails: contact?.emails,
    phones: contact?.phones,
  });

  if (!contact) {
    logger.debug('No contact provided, returning empty form data');
    return {};
  }

  // Convert emails to array format
  const emails: any[] = [];
  if (contact.emails && Array.isArray(contact.emails)) {
    contact.emails.forEach((email, index) => {
      let emailValue: string = '';
      let isPrimary: boolean = index === 0;

      if (typeof email === 'string') {
        emailValue = email;
      } else if (email.email) {
        emailValue = email.email;
        isPrimary = email.is_primary || index === 0;
      }

      if (emailValue) {
        emails.push({
          id:
            typeof email === 'object' && email.id
              ? email.id
              : `email-${contact.id}-${index}`,
          value: emailValue,
          isPrimary: isPrimary,
        });
      }
    });
  } else if (contact.email) {
    emails.push({
      id: `email-${contact.id}-0`,
      value: contact.email,
      isPrimary: true,
    });
  }

  // Convert phones to array format
  const phones: any[] = [];
  if (contact.phones && Array.isArray(contact.phones)) {
    contact.phones.forEach((phone, index) => {
      let phoneValue: string = '';
      let isPrimary: boolean = index === 0;

      if (typeof phone === 'string') {
        phoneValue = phone;
      } else if (phone.phone) {
        phoneValue = phone.phone;
        isPrimary = phone.is_primary || index === 0;
      }

      if (phoneValue) {
        phones.push({
          id:
            typeof phone === 'object' && phone.id
              ? phone.id
              : `phone-${contact.id}-${index}`,
          value: phoneValue,
          isPrimary: isPrimary,
        });
      }
    });
  } else if (contact.phone) {
    phones.push({
      id: `phone-${contact.id}-0`,
      value: contact.phone,
      isPrimary: true,
    });
  }

  const result = {
    firstName: contact.first_name || '',
    lastName: contact.last_name || '',
    displayName: contact.display_name || contact.displayName || '',
    emails:
      emails.length > 0
        ? emails
        : [{ id: 'email-0', value: '', isPrimary: true }],
    phones:
      phones.length > 0
        ? phones
        : [{ id: 'phone-0', value: '', isPrimary: true }],
    company: contact.company || '',
    jobTitle: contact.job_title || contact.jobTitle || '',
    linkedinUrl: contact.linkedin || contact.linkedin_link || '',
    notes: contact.notes || contact.description || '',
  };

  logger.debug('Converted contact to modal data', { modalData: result });
  return result;
}

// Convert ContactModal data back to Contact format
function modalDataToContact(data: any): Partial<Contact> {
  // Extract primary and secondary contact methods
  const primaryEmail =
    data.emails?.find((e: any) => e.isPrimary)?.value || data.emails?.[0]?.value || '';
  const emailArray = data.emails
    ?.filter((e: any) => e.value?.trim())
    .map((e: any, index: number) => ({
      id: e.id || `email-${index}`,
      contact_id: '', // Will be set by the service
      email: e.value,
      type: 'work' as const,
      is_primary: e.isPrimary,
      created_at: new Date().toISOString(),
    }));

  const primaryPhone =
    data.phones?.find((p: any) => p.isPrimary)?.value || data.phones?.[0]?.value || '';
  const phoneArray = data.phones
    ?.filter((p: any) => p.value?.trim())
    .map((p: any, index: number) => ({
      id: p.id || `phone-${index}`,
      contact_id: '', // Will be set by the service
      phone: p.value,
      type: 'work' as const,
      is_whatsapp: false,
      is_primary: p.isPrimary,
      created_at: new Date().toISOString(),
    }));

  return {
    first_name: data.firstName,
    last_name: data.lastName,
    display_name: data.displayName,
    email: primaryEmail, // For backward compatibility
    emails: emailArray?.length > 0 ? emailArray : undefined,
    phone: primaryPhone, // For backward compatibility
    phones: phoneArray?.length > 0 ? phoneArray : undefined,
    company: data.company,
    job_title: data.jobTitle,
    linkedin: data.linkedinUrl,
    linkedin_link: data.linkedinUrl, // Alternative field name
    notes: data.notes,
    description: data.notes, // Alternative field name
  };
}

export const EditContactModal: React.FC<EditContactModalProps> = ({
  open,
  onOpenChange,
  onSubmit,
  contact,
  loading,
}) => {
  logger.debug('EditContactModal render', {
    open,
    hasContact: !!contact,
    contact,
    contactEmails: contact?.emails,
    contactPhones: contact?.phones,
  });

  const handleSubmit = async (workflowData: any) => {
    logger.debug('EditContactModal handleSubmit called', { workflowData });
    // Extract contact data from workflow result
    const contactData = workflowData.information || workflowData;
    const mapped = modalDataToContact(contactData);
    logger.debug('Converted to contact format', { mapped });
    await onSubmit(mapped);
  };

  const initialData = contactToModalData(contact);

  logger.debug('Passing initial data to ContactModal', {
    initialData,
    mode: contact ? 'update' : 'create',
    contactId: contact?.id,
  });

  return (
    <ContactModal
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={handleSubmit}
      mode={contact ? 'update' : 'create'}
      initialData={initialData}
      data-testid="edit-modal"
    />
  );
};

export default EditContactModal;
