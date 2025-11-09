/**
 * Normalization Utilities for Entity Deduplication
 *
 * Provides normalization functions for contacts, companies, and other entities
 * to facilitate accurate duplicate detection and matching.
 *
 * @module normalizationUtils
 */

import type { Entity } from '../types/kg';

/**
 * Entity types supported for blocking key generation
 */
export type EntityType = 'Contact' | 'Company' | 'Email' | 'Phone' | string;

/**
 * Normalize phone number to digits only
 *
 * Removes all formatting characters (spaces, dashes, parentheses, dots)
 * and extracts only digits. Preserves country codes.
 *
 * @param phone - Phone number in any format
 * @returns Normalized phone number with digits only
 *
 * @example
 * normalizePhone('(555) 123-4567') // '5551234567'
 * normalizePhone('+1-555-123-4567') // '15551234567'
 */
export function normalizePhone(phone: string): string {
  if (!phone) return '';

  // Extract only digits (0-9)
  let digits = phone.replace(/\D/g, '');

  // Strip '00' international dialing prefix (used instead of '+' in many countries)
  if (digits.startsWith('00')) {
    digits = digits.substring(2);
  }

  // If starts with 1 and has 11 digits, it's likely US with country code
  // Strip the leading 1 to match phones without country code
  if (digits.startsWith('1') && digits.length === 11) {
    return digits.substring(1);
  }

  return digits;
}

/**
 * Normalize domain name for consistent matching
 *
 * - Converts to lowercase
 * - Removes www prefix
 * - Removes http:// and https:// protocols
 * - Removes trailing slashes
 * - Removes paths and query strings
 * - Removes port numbers
 * - Preserves subdomains (except www)
 *
 * @param domain - Domain in any format (URL, domain, etc.)
 * @returns Normalized domain name
 *
 * @example
 * normalizeDomain('https://www.Apple.COM/') // 'apple.com'
 * normalizeDomain('mail.google.com:8080') // 'mail.google.com'
 */
export function normalizeDomain(domain: string): string {
  if (!domain) return '';

  let normalized = domain.toLowerCase().trim();

  // Remove protocol (http:// or https://)
  normalized = normalized.replace(/^https?:\/\//, '');

  // Remove www prefix
  normalized = normalized.replace(/^www\./, '');

  // Remove port number
  normalized = normalized.replace(/:\d+/, '');

  // Remove path, query string, and hash
  normalized = normalized.replace(/[/?#].*$/, '');

  // Remove trailing slashes
  normalized = normalized.replace(/\/+$/, '');

  return normalized;
}

/**
 * Normalize company name for matching
 *
 * - Strips common legal suffixes (Inc., Corp., LLC, Ltd., Co., Company, Corporation)
 * - Normalizes whitespace (multiple spaces → single space)
 * - Trims leading/trailing whitespace
 * - Converts to lowercase
 * - Handles comma before suffix
 * - Case-insensitive suffix matching
 *
 * @param name - Company name with potential legal suffixes
 * @returns Normalized company name without legal suffixes
 *
 * @example
 * normalizeCompanyName('Apple Inc.') // 'apple'
 * normalizeCompanyName('Microsoft Corporation') // 'microsoft'
 * normalizeCompanyName('Acme, LLC') // 'acme'
 */
export function normalizeCompanyName(name: string): string {
  if (!name) return '';

  let normalized = name.trim();

  // Legal suffixes to remove (case-insensitive)
  const suffixes = [
    /\s+corporation\.?$/i,
    /\s+incorporated\.?$/i,
    /\s+company\.?$/i,
    /\s+corp\.?$/i,
    /\s+inc\.?$/i,
    /\s+llc\.?$/i,
    /\s+ltd\.?$/i,
    /\s+co\.?$/i,
    /,\s*inc\.?$/i,
    /,\s*corp\.?$/i,
    /,\s*llc\.?$/i,
    /,\s*ltd\.?$/i,
  ];

  // Remove suffixes iteratively (handles multiple suffixes)
  let previousLength;
  do {
    previousLength = normalized.length;
    for (const suffix of suffixes) {
      normalized = normalized.replace(suffix, '');
    }
    normalized = normalized.trim();
  } while (normalized.length !== previousLength && normalized.length > 0);

  // Remove any trailing commas left after suffix removal
  normalized = normalized.replace(/,\s*$/, '');

  // Normalize whitespace (multiple spaces → single space)
  normalized = normalized.replace(/\s+/g, ' ');

  // Convert to lowercase for case-insensitive matching
  normalized = normalized.toLowerCase();

  return normalized.trim();
}

/**
 * Generate blocking keys for efficient entity comparison
 *
 * Blocking keys partition records into smaller groups before comparison,
 * reducing O(n²) complexity to O(n × k) where k is average block size.
 *
 * **Contact Blocking Keys:**
 * - email_domain:{domain} - Group by email domain
 * - phone_area:{area_code} - Group by phone area code (first 3 digits)
 * - lastname_initial:{letter} - Group by first letter of last name
 *
 * **Company Blocking Keys:**
 * - domain:{normalized_domain} - Group by exact domain
 * - domain_tld:{tld} - Group by top-level domain (.com, .org, etc.)
 * - name_initial:{letter} - Group by first letter of company name
 *
 * @param entity - Entity with properties to generate blocking keys from
 * @param type - Entity type ('Contact' or 'Company')
 * @returns Array of blocking keys in format "type:value"
 *
 * @example
 * // Contact with email
 * generateBlockingKeys({ properties: { email: 'john@example.com' } }, 'Contact')
 * // Returns: ['email_domain:example.com', ...]
 *
 * // Company with domain
 * generateBlockingKeys({ properties: { domain: 'apple.com' } }, 'Company')
 * // Returns: ['domain:apple.com', 'domain_tld:com', 'name_initial:a']
 */
export function generateBlockingKeys(
  entity: Partial<Entity> | { properties: any },
  type: EntityType
): string[] {
  const keys: string[] = [];
  const properties = entity.properties || {};

  if (type === 'Contact') {
    // Email domain blocking key
    const email = properties.email || properties.address;
    if (email && typeof email === 'string') {
      const domain = email.split('@')[1];
      if (domain) {
        keys.push(`email_domain:${domain.toLowerCase()}`);
      }
    }

    // Phone area code blocking key (first 3 digits after country code)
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

    // Last name first letter blocking key
    const lastName = properties.last_name || properties.lastName;
    if (lastName && typeof lastName === 'string' && lastName.length > 0) {
      keys.push(`lastname_initial:${lastName.charAt(0).toLowerCase()}`);
    }
  } else if (type === 'Company') {
    // Domain blocking key (exact domain)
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

    // Company name first letter blocking key
    const companyName = properties.name || properties.company_name;
    if (companyName && typeof companyName === 'string' && companyName.length > 0) {
      const normalized = normalizeCompanyName(companyName);
      if (normalized.length > 0) {
        keys.push(`name_initial:${normalized.charAt(0).toLowerCase()}`);
      }
    }
  }

  return keys;
}
