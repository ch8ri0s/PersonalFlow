// SPDX-License-Identifier: EUPL-1.2
import { Contact } from '../../../types';
import type { ContactFormData } from '../../../components/ContactModal/types';

export function mapContactToModalData(
  editingContact: Contact
): Partial<ContactFormData> {
  return {
    firstName: editingContact.firstName,
    lastName: editingContact.lastName,
    jobTitle: editingContact.jobTitle ?? undefined,
    companyName: editingContact.company ?? undefined,
    notes: editingContact.notes ?? undefined,
    emails: editingContact.emails?.map((e: any) => ({
      id: e.id,
      value: e.email,
      isPrimary: e.isPrimary,
      type: e.type || 'work',
    })),
    phones: editingContact.phones?.map((p: any) => ({
      id: p.id,
      value: p.phone,
      isPrimary: p.isPrimary,
      type: p.type || 'work',
    })),
    // Key must match ContactFormData / the form (`linkedinUrl`, lower-case i).
    linkedinUrl:
      editingContact.linkedin ?? editingContact.linkedinUrl ?? undefined,
  };
}
