import { Contact } from '../../../types';

export function mapContactToModalData(editingContact: Contact) {
  return {
    firstName: editingContact.firstName,
    lastName: editingContact.lastName,
    jobTitle: editingContact.jobTitle ?? undefined,
    companyName: editingContact.company ?? undefined,
    notes: editingContact.notes ?? undefined,
    emails: editingContact.emails?.map((e: any) => ({
      value: e.email,
      isPrimary: e.isPrimary,
      type: e.type || 'work',
    })),
    phones: editingContact.phones?.map((p: any) => ({
      value: p.phone,
      isPrimary: p.isPrimary,
      type: p.type || 'work',
    })),
    linkedInUrl: editingContact.linkedin ?? undefined,
  };
}
