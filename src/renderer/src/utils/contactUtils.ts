// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Display Utilities
 *
 * Provides utility functions for displaying contact information
 * consistently across the application.
 *
 * Handles both camelCase (frontend) and snake_case (backend) field formats.
 */

/**
 * Contact data that can be passed to display utilities.
 * Supports both camelCase and snake_case field names for compatibility
 * with frontend components and backend data.
 */
export interface ContactDisplayData {
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  name?: string | null;
  // Snake case variants (backend format)
  first_name?: string | null;
  last_name?: string | null;
  display_name?: string | null;
}

/**
 * Gets a trimmed string value, returning empty string for null/undefined/whitespace-only values.
 */
function getTrimmedValue(value: string | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  return value.trim();
}

/**
 * Gets the first name from contact data, supporting both camelCase and snake_case.
 * Prioritizes camelCase (frontend format) over snake_case (backend format).
 */
function getFirstName(contact: ContactDisplayData): string {
  return (
    getTrimmedValue(contact.firstName) || getTrimmedValue(contact.first_name)
  );
}

/**
 * Gets the last name from contact data, supporting both camelCase and snake_case.
 * Prioritizes camelCase (frontend format) over snake_case (backend format).
 */
function getLastName(contact: ContactDisplayData): string {
  return (
    getTrimmedValue(contact.lastName) || getTrimmedValue(contact.last_name)
  );
}

/**
 * Gets the display name from contact data, supporting both camelCase and snake_case.
 * Prioritizes camelCase (frontend format) over snake_case (backend format).
 */
function getDisplayName(contact: ContactDisplayData): string {
  return (
    getTrimmedValue(contact.displayName) ||
    getTrimmedValue(contact.display_name)
  );
}

/**
 * Returns the display name for a contact, following this priority:
 *
 * 1. "firstName lastName" if both exist
 * 2. firstName only if lastName is empty
 * 3. lastName only if firstName is empty
 * 4. displayName field as fallback
 * 5. name field as fallback
 * 6. "Unnamed Contact" as final fallback
 *
 * Handles:
 * - null and undefined values
 * - whitespace-only values (treated as empty)
 * - both camelCase and snake_case field names
 *
 * @param contact - Contact data with potential name fields
 * @returns Display-ready name string
 *
 * @example
 * getContactDisplayName({ firstName: 'Roman', lastName: 'Josi' })
 * // Returns: 'Roman Josi'
 *
 * @example
 * getContactDisplayName({ displayName: 'Roman Josi' })
 * // Returns: 'Roman Josi'
 *
 * @example
 * getContactDisplayName({})
 * // Returns: 'Unnamed Contact'
 */
export function getContactDisplayName(contact: ContactDisplayData): string {
  const firstName = getFirstName(contact);
  const lastName = getLastName(contact);

  // Priority 1: firstName + lastName combination
  if (firstName && lastName) {
    return `${firstName} ${lastName}`;
  }

  // Priority 2: firstName only
  if (firstName) {
    return firstName;
  }

  // Priority 3: lastName only
  if (lastName) {
    return lastName;
  }

  // Priority 4: displayName fallback
  const displayName = getDisplayName(contact);
  if (displayName) {
    return displayName;
  }

  // Priority 5: name field fallback
  const name = getTrimmedValue(contact.name);
  if (name) {
    return name;
  }

  // Priority 6: Final fallback
  return 'Unnamed Contact';
}

/**
 * Returns initials for a contact, suitable for avatar display.
 *
 * Follows this priority for generating initials:
 * 1. First letter of firstName + first letter of lastName
 * 2. First two letters of firstName (if no lastName)
 * 3. First two letters of lastName (if no firstName)
 * 4. First letters of first and last words of displayName
 * 5. "??" as fallback when no name data exists
 *
 * @param contact - Contact data with potential name fields
 * @returns Two-character initials string (uppercase)
 *
 * @example
 * getContactInitials({ firstName: 'Roman', lastName: 'Josi' })
 * // Returns: 'RJ'
 *
 * @example
 * getContactInitials({ firstName: 'Roman' })
 * // Returns: 'RO'
 *
 * @example
 * getContactInitials({})
 * // Returns: '??'
 */
export function getContactInitials(contact: ContactDisplayData): string {
  const firstName = getFirstName(contact);
  const lastName = getLastName(contact);

  // Case 1: Both firstName and lastName exist
  if (firstName && lastName) {
    return `${firstName[0]}${lastName[0]}`.toUpperCase();
  }

  // Case 2: Only firstName exists - take first two characters
  if (firstName) {
    const initials = firstName.substring(0, 2);
    return initials.toUpperCase();
  }

  // Case 3: Only lastName exists - take first two characters
  if (lastName) {
    const initials = lastName.substring(0, 2);
    return initials.toUpperCase();
  }

  // Case 4: Try displayName
  const displayName = getDisplayName(contact);
  if (displayName) {
    const words = displayName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      // Take first letter of first word and first letter of last word
      return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
    }
    if (words.length === 1) {
      // Single word - take first two characters
      return words[0].substring(0, 2).toUpperCase();
    }
  }

  // Case 5: Fallback
  return '??';
}

/**
 * Email data structure supporting both camelCase and snake_case formats.
 */
export interface EmailData {
  email?: string | null;
  isPrimary?: boolean;
  is_primary?: boolean;
}

/**
 * Phone data structure supporting both camelCase and snake_case formats.
 */
export interface PhoneData {
  phone?: string | null;
  isPrimary?: boolean;
  is_primary?: boolean;
}

/**
 * Contact data with emails array for extracting primary email.
 */
export interface ContactWithEmails {
  emails?: EmailData[] | null;
}

/**
 * Contact data with phones array for extracting primary phone.
 */
export interface ContactWithPhones {
  phones?: PhoneData[] | null;
}

/**
 * Gets the primary email from a contact's emails array.
 *
 * Priority:
 * 1. Email marked as primary (isPrimary or is_primary)
 * 2. First email in the array
 * 3. Empty string if no emails
 *
 * @param contact - Contact data with emails array
 * @returns Primary email address or empty string
 *
 * @example
 * getPrimaryEmail({ emails: [{ email: 'test@example.com', isPrimary: true }] })
 * // Returns: 'test@example.com'
 */
export function getPrimaryEmail(contact: ContactWithEmails): string {
  if (!contact.emails || contact.emails.length === 0) {
    return '';
  }

  // Find email marked as primary (support both camelCase and snake_case)
  const primary = contact.emails.find((e) => e.isPrimary || e.is_primary);
  if (primary?.email) {
    return primary.email;
  }

  // Fallback to first email
  return contact.emails[0]?.email || '';
}

/**
 * Gets the primary phone from a contact's phones array.
 *
 * Priority:
 * 1. Phone marked as primary (isPrimary or is_primary)
 * 2. First phone in the array
 * 3. Empty string if no phones
 *
 * @param contact - Contact data with phones array
 * @returns Primary phone number or empty string
 *
 * @example
 * getPrimaryPhone({ phones: [{ phone: '+1-555-1234', isPrimary: true }] })
 * // Returns: '+1-555-1234'
 */
export function getPrimaryPhone(contact: ContactWithPhones): string {
  if (!contact.phones || contact.phones.length === 0) {
    return '';
  }

  // Find phone marked as primary (support both camelCase and snake_case)
  const primary = contact.phones.find((p) => p.isPrimary || p.is_primary);
  if (primary?.phone) {
    return primary.phone;
  }

  // Fallback to first phone
  return contact.phones[0]?.phone || '';
}
