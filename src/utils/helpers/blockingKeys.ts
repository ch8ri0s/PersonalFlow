// SPDX-License-Identifier: EUPL-1.2
/**
 * Blocking key generation helpers
 * Extracted from normalizationUtils.ts to reduce complexity
 */

import {
  normalizePhone,
  normalizeDomain,
  normalizeCompanyName,
} from '../normalizationUtils';

export interface BlockingKeyEntity {
  properties?: Record<string, unknown>;
}

/**
 * Generate email-based blocking keys for Contacts
 */
export function generateEmailBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const email = properties.email || properties.address;

  if (email && typeof email === 'string') {
    const domain = email.split('@')[1];
    if (domain) {
      keys.push(`email_domain:${domain.toLowerCase()}`);
    }
  }

  return keys;
}

/**
 * Generate phone-based blocking keys for Contacts
 */
export function generatePhoneBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const phone = properties.phone || properties.number;

  if (phone && typeof phone === 'string') {
    const normalized = normalizePhone(phone);
    if (normalized.length >= 3) {
      // Handle country codes: if starts with 1, take next 3 digits
      const areaCode =
        normalized.startsWith('1') && normalized.length >= 4
          ? normalized.substring(1, 4)
          : normalized.substring(0, 3);
      keys.push(`phone_area:${areaCode}`);
    }
  }

  return keys;
}

/**
 * Generate last name-based blocking keys for Contacts
 */
export function generateLastNameBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const lastName = properties.last_name || properties.lastName;

  if (lastName && typeof lastName === 'string' && lastName.length > 0) {
    keys.push(`lastname_initial:${lastName.charAt(0).toLowerCase()}`);
  }

  return keys;
}

/**
 * Generate domain-based blocking keys for Companies
 */
export function generateDomainBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const domain = properties.domain;

  if (domain && typeof domain === 'string') {
    const normalizedDomain = normalizeDomain(domain);
    if (normalizedDomain) {
      keys.push(`domain:${normalizedDomain}`);

      // Domain TLD blocking key (.com, .org, etc.)
      const tldMatch = normalizedDomain.match(/\.([a-z]+)$/);
      if (tldMatch) {
        keys.push(`domain_tld:${tldMatch[1]}`);
      }
    }
  }

  return keys;
}

/**
 * Generate company name-based blocking keys for Companies
 */
export function generateCompanyNameBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const companyName = properties.name || properties.company_name;

  if (
    companyName &&
    typeof companyName === 'string' &&
    companyName.length > 0
  ) {
    const normalized = normalizeCompanyName(companyName);
    if (normalized.length > 0) {
      keys.push(`name_initial:${normalized.charAt(0).toLowerCase()}`);
    }
  }

  return keys;
}
