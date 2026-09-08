// SPDX-License-Identifier: EUPL-1.2
import type { Contact } from '../../types/contacts';

export function buildContactModalInitialData(
  contact: Contact,
  companyName?: string
) {
  return {
    firstName: contact.firstName,
    lastName: contact.lastName,
    jobTitle: contact.jobTitle || undefined,
    companyName: contact.company || companyName || undefined,
    notes: contact.notes || undefined,
    emails: contact.emails?.map(
      (e: {
        id?: string;
        email: string;
        isPrimary: boolean;
        type?: string;
      }) => ({
        id: e.id,
        value: e.email,
        isPrimary: e.isPrimary,
        type: e.type || 'work',
      })
    ),
    phones: contact.phones?.map(
      (p: {
        id?: string;
        phone: string;
        isPrimary: boolean;
        type?: string;
      }) => ({
        id: p.id,
        value: p.phone,
        isPrimary: p.isPrimary,
        type: p.type || 'work',
      })
    ),
    linkedinUrl: contact.linkedin || undefined,
  };
}
