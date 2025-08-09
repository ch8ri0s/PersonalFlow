import React from 'react';
import { Contact } from '../types';
import UnifiedAddContactModal from './UnifiedAddContactModal';
import {
  UnifiedContactFormData,
  ContactMethodEntry,
  MeetingIDEntry,
} from '../types/UnifiedContactModal';
import { logger } from '../utils/logger';

// Clean unified interface - no legacy support
interface EditContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: Partial<Contact>) => Promise<void>;
  contact: Contact | null;
  loading?: boolean;
}

// Convert Contact to UnifiedContactFormData
function contactToUnifiedFormData(
  contact: Contact | null
): Partial<UnifiedContactFormData> {
  logger.debug('Converting contact to unified form data', {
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

  // Convert emails to ContactMethodEntry format
  const emails: ContactMethodEntry[] = [];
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

  // Convert phones to ContactMethodEntry format
  const phones: ContactMethodEntry[] = [];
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

  // Convert meeting IDs to MeetingIDEntry format
  const meetingIds: MeetingIDEntry[] = [];
  if (contact.meeting_ids && Array.isArray(contact.meeting_ids)) {
    contact.meeting_ids.forEach((meeting, index) => {
      let meetingId = '';
      let platform: MeetingIDEntry['platform'] = 'other';
      let isPrimary = index === 0;

      if (typeof meeting === 'string') {
        meetingId = meeting;
      } else if (meeting.meeting_id) {
        meetingId = meeting.meeting_id;
        isPrimary = meeting.is_primary || index === 0;
        // Map database platform names to UI platform names
        if (meeting.platform === 'google_meet') {
          platform = 'google-meet';
        } else if (meeting.platform === 'zoom') {
          platform = 'zoom';
        } else if (meeting.platform === 'teams') {
          platform = 'teams';
        } else {
          platform = 'other';
        }
      }

      if (meetingId) {
        meetingIds.push({
          id:
            typeof meeting === 'object' && meeting.id
              ? meeting.id
              : `meeting-${contact.id}-${index}`,
          platform,
          meetingId,
          isPrimary: isPrimary,
        });
      }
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
    addresses: [], // Not implemented in current Contact type
    meetingIds: meetingIds,
    company: contact.company || '',
    jobTitle: contact.job_title || contact.jobTitle || '',
    linkedinUrl: contact.linkedin || contact.linkedin_link || '',
    notes: contact.notes || contact.description || '',
  };

  logger.debug('Converted contact to form data', { formData: result });
  return result;
}

// Convert UnifiedContactFormData back to Contact format
function unifiedFormDataToContact(
  data: UnifiedContactFormData
): Partial<Contact> {
  // Extract primary and secondary contact methods
  const primaryEmail =
    data.emails.find((e) => e.isPrimary)?.value || data.emails[0]?.value || '';
  const emailArray = data.emails
    .filter((e) => e.value.trim())
    .map((e, index) => ({
      id: e.id || `email-${index}`,
      contact_id: '', // Will be set by the service
      email: e.value,
      type: 'work' as const,
      is_primary: e.isPrimary,
      created_at: new Date().toISOString(),
    }));

  const primaryPhone =
    data.phones.find((p) => p.isPrimary)?.value || data.phones[0]?.value || '';
  const phoneArray = data.phones
    .filter((p) => p.value.trim())
    .map((p, index) => ({
      id: p.id || `phone-${index}`,
      contact_id: '', // Will be set by the service
      phone: p.value,
      type: 'work' as const,
      is_whatsapp: false,
      is_primary: p.isPrimary,
      created_at: new Date().toISOString(),
    }));

  const meetingIdArray = data.meetingIds
    .filter((m) => m.meetingId.trim())
    .map((m, index) => ({
      id: m.id || `meeting-${index}`,
      contact_id: '', // Will be set by the service
      platform:
        m.platform === 'google-meet'
          ? ('google_meet' as const)
          : m.platform === 'webex'
            ? ('zoom' as const) // Map webex to zoom for compatibility
            : (m.platform as 'zoom' | 'teams' | 'other'), // Ensure type compatibility
      meeting_id: m.meetingId,
      is_primary: m.isPrimary,
      created_at: new Date().toISOString(),
    }));

  return {
    first_name: data.firstName,
    last_name: data.lastName,
    display_name: data.displayName,
    email: primaryEmail, // For backward compatibility
    emails: emailArray.length > 0 ? emailArray : undefined,
    phone: primaryPhone, // For backward compatibility
    phones: phoneArray.length > 0 ? phoneArray : undefined,
    meeting_ids: meetingIdArray.length > 0 ? meetingIdArray : undefined,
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

  const handleSubmit = async (data: UnifiedContactFormData) => {
    logger.debug('EditContactModal handleSubmit called', { data });
    const contactData = unifiedFormDataToContact(data);
    logger.debug('Converted to contact format', { contactData });
    await onSubmit(contactData);
  };

  const initialData = contactToUnifiedFormData(contact);

  logger.debug('Passing initial data to UnifiedAddContactModal', {
    initialData,
    mode: contact ? 'edit' : 'create',
    contactId: contact?.id,
  });

  return (
    <UnifiedAddContactModal
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={handleSubmit}
      mode={contact ? 'edit' : 'create'}
      initialData={initialData}
      loading={loading}
      source="contact-list"
      data-testid="edit-modal"
    />
  );
};

export default EditContactModal;
