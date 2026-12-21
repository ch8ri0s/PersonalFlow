// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure display formatters for the contact table.
 *
 * Split out of `useContactTableColumns` to keep that file under the 500-line
 * limit enforced by `npm run check:components`. These were already re-exported
 * from there, so they were public API in all but location.
 */
import { Contact } from '../../types/contacts';

export const getInitials = (contact: Contact): string => {
  const first = contact.firstName?.[0] || '';
  const last = contact.lastName?.[0] || '';
  return `${first}${last}`.toUpperCase() || '?';
};

export const getPrimaryEmail = (contact: Contact): string => {
  return (
    contact.emails?.find((e) => e.isPrimary)?.email ||
    contact.emails?.[0]?.email ||
    contact.email ||
    ''
  );
};

export const getPrimaryPhone = (contact: Contact): string => {
  return (
    contact.phones?.find((p) => p.isPrimary)?.phone ||
    contact.phones?.[0]?.phone ||
    contact.phone ||
    ''
  );
};

export const getDisplayName = (contact: Contact): string => {
  if (contact.displayName && contact.displayName !== 'Unnamed Contact') {
    return contact.displayName;
  }
  const firstName = contact.firstName || '';
  const lastName = contact.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  if (fullName) return fullName;
  const primaryEmail = getPrimaryEmail(contact);
  if (primaryEmail) return primaryEmail;
  return 'Unnamed Contact';
};
