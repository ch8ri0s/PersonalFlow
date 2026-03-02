// SPDX-License-Identifier: EUPL-1.2
/**
 * Normalization Utilities for Entity Deduplication
 *
 * Provides normalization functions for contacts, companies, and other entities
 * to facilitate accurate duplicate detection and matching.
 *
 * @module normalizationUtils
 */

import type { Entity } from '../types/kg';
import {
  generateEmailBlockingKeys,
  generatePhoneBlockingKeys,
  generateLastNameBlockingKeys,
  generateDomainBlockingKeys,
  generateCompanyNameBlockingKeys,
} from './helpers/blockingKeys';

/**
 * Entity types supported for blocking key generation
 */
export type EntityType = 'Contact' | 'Company' | 'Email' | 'Phone' | string;

/**
 * Configuration options for phone normalization
 *
 * @property stripCountryCode - Whether to remove country code from normalized result
 * @property countryCode - Country code to strip (e.g., '1' for US/Canada, '44' for UK)
 */
export interface PhoneNormalizationConfig {
  /** Whether to strip the country code (default: false) */
  stripCountryCode?: boolean;
  /** Country code to strip (e.g., '1', '44', '49') */
  countryCode?: string;
}

/**
 * Normalize phone number to digits only
 *
 * **Behavior Change (2025-11-10)**: Now PRESERVES country codes by default.
 * Use configuration to strip country codes if needed.
 *
 * **Why this matters**: Different countries can share country codes:
 * - +1: US, Canada, Caribbean (Jamaica +1876, Bahamas +1242, etc.)
 * - Stripping automatically caused false positives across countries
 *
 * Removes all formatting characters (spaces, dashes, parentheses, dots)
 * and extracts only digits.
 *
 * @param phone - Phone number in any format
 * @param config - Optional configuration for country code handling
 * @returns Normalized phone number with digits only
 *
 * @example
 * // Default: preserve country codes
 * normalizePhone('+1 416 123-4567') // '14161234567' (Canadian number)
 * normalizePhone('+44 20 7123 4567') // '442071234567' (UK number)
 *
 * @example
 * // With config: strip specific country code
 * normalizePhone('+1 555 123-4567', { stripCountryCode: true, countryCode: '1' })
 * // '5551234567'
 */
export function normalizePhone(
  phone: string,
  config?: PhoneNormalizationConfig
): string {
  if (!phone) return '';

  // Extract only digits (0-9)
  let digits = phone.replace(/\D/g, '');

  // Strip '00' international dialing prefix (used instead of '+' in many countries)
  if (digits.startsWith('00')) {
    digits = digits.substring(2);
  }

  // CHANGED (2025-11-10): Only strip country code if explicitly configured
  // Previous behavior incorrectly stripped +1 from ALL 11-digit numbers,
  // breaking Canadian (+1 416...) and Caribbean (+1876...) numbers
  if (config?.stripCountryCode && config.countryCode) {
    if (digits.startsWith(config.countryCode)) {
      const codeLength = config.countryCode.length;
      digits = digits.substring(codeLength);
    }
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
    // English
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
    // Swiss / German
    /\s+gmbh\s*&\s*co\.?\s*kg\.?$/i,
    /\s+gmbh\.?$/i,
    /\s+ag\.?$/i,
    /\s+kg\.?$/i,
    /,\s*gmbh\.?$/i,
    /,\s*ag\.?$/i,
    // French
    /\s+sarl\.?$/i,
    /\s+sas\.?$/i,
    /\s+sa\.?$/i,
    /,\s*sarl\.?$/i,
    /,\s*sa\.?$/i,
    // Italian
    /\s+s\.?p\.?a\.?$/i,
    /\s+s\.?r\.?l\.?$/i,
    // Dutch
    /\s+b\.?v\.?$/i,
    /\s+n\.?v\.?$/i,
    // Spanish
    /\s+s\.?l\.?$/i,
  ];

  // Remove suffixes iteratively (handles multiple suffixes)
  // Safety: Maximum 10 iterations to prevent infinite loops
  const MAX_ITERATIONS = 10;
  let iterations = 0;
  let previousLength;

  do {
    previousLength = normalized.length;
    for (const suffix of suffixes) {
      normalized = normalized.replace(suffix, '');
    }
    normalized = normalized.trim();
    iterations++;
  } while (
    normalized.length !== previousLength &&
    normalized.length > 0 &&
    iterations < MAX_ITERATIONS
  );

  // Remove any trailing commas left after suffix removal
  normalized = normalized.replace(/,\s*$/, '');

  // Normalize whitespace (multiple spaces → single space)
  normalized = normalized.replace(/\s+/g, ' ');

  // Remove leading "The " prefix (case-insensitive, word boundary)
  normalized = normalized.replace(/^the\s+/i, '');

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
  entity: Partial<Entity> | import('./helpers/blockingKeys').BlockingKeyEntity,
  type: EntityType
): string[] {
  const properties = entity.properties || {};

  if (type === 'Contact') {
    return [
      ...generateEmailBlockingKeys(properties),
      ...generatePhoneBlockingKeys(properties),
      ...generateLastNameBlockingKeys(properties),
    ];
  }

  if (type === 'Company') {
    return [
      ...generateDomainBlockingKeys(properties),
      ...generateCompanyNameBlockingKeys(properties),
    ];
  }

  return [];
}
