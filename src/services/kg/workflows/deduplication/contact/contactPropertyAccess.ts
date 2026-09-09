// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact property accessors used by ContactDeduplicationStrategy.
 *
 * Kept pure so helper unit tests can import without reaching into private
 * class methods.
 *
 * @module deduplication/contact/contactPropertyAccess
 */

/**
 * Normalize a single field value. Preserves empty strings; maps null/undefined
 * to undefined.
 */
export function normalizeField<T>(
  value: T | null | undefined,
  normalizer: (v: T) => string
): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (value === '') {
    return '';
  }
  return normalizer(value);
}

/** Extract primary email from entity properties (emails[] or email string). */
export function extractPrimaryEmail(
  properties: Record<string, unknown>
): string | undefined {
  if (properties.email && typeof properties.email === 'string') {
    return properties.email;
  }
  const emailArray = (properties.emails as unknown[]) || [];
  const primaryEmailObj =
    emailArray.find(
      (e: unknown) =>
        typeof e === 'object' &&
        e !== null &&
        ((e as { is_primary?: boolean; isPrimary?: boolean }).is_primary ||
          (e as { isPrimary?: boolean }).isPrimary)
    ) || emailArray[0];
  if (!primaryEmailObj || typeof primaryEmailObj !== 'object') {
    return undefined;
  }
  const row = primaryEmailObj as { address?: string; value?: string };
  return row.address || row.value;
}

/** Extract primary phone from entity properties (phones[] or phone string). */
export function extractPrimaryPhone(
  properties: Record<string, unknown>
): string | undefined {
  if (properties.phone && typeof properties.phone === 'string') {
    return properties.phone;
  }
  const phoneArray = (properties.phones as unknown[]) || [];
  const primaryPhoneObj =
    phoneArray.find(
      (p: unknown) =>
        typeof p === 'object' &&
        p !== null &&
        ((p as { is_primary?: boolean; isPrimary?: boolean }).is_primary ||
          (p as { isPrimary?: boolean }).isPrimary)
    ) || phoneArray[0];
  if (!primaryPhoneObj || typeof primaryPhoneObj !== 'object') {
    return undefined;
  }
  const row = primaryPhoneObj as { number?: string; value?: string };
  return row.number || row.value;
}

export function collectAllEmails(
  properties: Record<string, unknown>,
  primaryEmail: string | undefined
): string[] {
  const emails: string[] = [];
  if (primaryEmail) emails.push(primaryEmail);
  if (Array.isArray(properties.emails)) {
    for (const entry of properties.emails) {
      if (typeof entry === 'string') emails.push(entry);
      else if (entry && typeof entry === 'object') {
        const row = entry as { address?: string; value?: string };
        const addr = row.address || row.value;
        if (addr) emails.push(addr);
      }
    }
  }
  if (
    typeof properties.email === 'string' &&
    properties.email !== primaryEmail
  ) {
    emails.push(properties.email);
  }
  return emails.filter(Boolean);
}

export function collectAllPhones(
  properties: Record<string, unknown>,
  primaryPhone: string | undefined
): string[] {
  const phones: string[] = [];
  if (primaryPhone) phones.push(primaryPhone);
  if (Array.isArray(properties.phones)) {
    for (const entry of properties.phones) {
      if (typeof entry === 'string') phones.push(entry);
      else if (entry && typeof entry === 'object') {
        const row = entry as { number?: string; value?: string };
        const num = row.number || row.value;
        if (num) phones.push(num);
      }
    }
  }
  if (
    typeof properties.phone === 'string' &&
    properties.phone !== primaryPhone
  ) {
    phones.push(properties.phone);
  }
  return phones.filter(Boolean);
}
