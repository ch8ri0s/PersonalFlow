// SPDX-License-Identifier: EUPL-1.2
/**
 * Display-name derivation for the contact detail page.
 *
 * Deliberately separate from `ContactTable/contactTableFormatters`: that one
 * falls back to the literal string 'Unnamed Contact', whereas the detail page
 * resolves the fallback through i18n. Merging them would change what the table
 * renders, so they stay distinct.
 *
 * Split out of `pages/ContactDetail.tsx` to keep it under the 500-line file
 * limit enforced by `npm run check:components`.
 */
import type { Contact } from '../../types/contacts';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Prefers displayName, then first/last, then primary email, then the i18n fallback. */
export const buildContactDisplayName = (c: Contact, t: Translate): string => {
  if (c.displayName && c.displayName !== t('contacts.unnamedContact')) {
    return c.displayName;
  }

  const fullName = `${c.firstName || ''} ${c.lastName || ''}`.trim();
  if (fullName) return fullName;

  const primaryEmail =
    c.emails?.find((e) => e.isPrimary)?.email ||
    c.emails?.[0]?.email ||
    c.email;
  if (primaryEmail) return primaryEmail;

  return t('contacts.unnamedContact');
};

export const getContactInitials = (c: Contact): string =>
  `${c.firstName?.[0] || ''}${c.lastName?.[0] || ''}`.toUpperCase() || '?';
