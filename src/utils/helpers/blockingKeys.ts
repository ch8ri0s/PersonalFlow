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
import type { EntityType } from '../normalizationUtils';
import type { Entity } from '../../types/kg';
import { normalizeLinkedInUrlOrNull } from '../../shared/linkedin/normalizeUrl';

export interface BlockingKeyEntity {
  properties?: Record<string, unknown>;
}

/**
 * Pull a string-like value from a relation entry. ContactHydrationService
 * stores email/phone relations as objects ({address, type, is_primary, ...}
 * or {number, type, is_primary, ...}). Older fixtures may store them as
 * { value: ... } or just plain strings. Tolerate all three.
 */
function extractRelationString(
  entry: unknown,
  preferredKey: 'address' | 'number'
): string | undefined {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    const obj = entry as Record<string, unknown>;
    const v = obj[preferredKey] ?? obj.value;
    return typeof v === 'string' ? v : undefined;
  }
  return undefined;
}

/**
 * Generate email-based blocking keys for Contacts.
 *
 * Reads BOTH the singular `properties.email` (used by some integrations
 * and test fixtures) AND the plural `properties.emails` array populated
 * by ContactHydrationService. Apple-imported contacts only have the
 * plural form because Apple sync stores emails as `has_email` relations
 * — without this, those contacts get only `lastname_initial:X` blocking
 * keys, which silently cripples cross-domain blocking at scale.
 *
 * Emits one `email_domain:<domain>` key per unique domain.
 */
export function generateEmailBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const candidates: string[] = [];
  const single = properties.email ?? properties.address;
  if (typeof single === 'string') candidates.push(single);
  const arr = properties.emails;
  if (Array.isArray(arr)) {
    for (const entry of arr) {
      const s = extractRelationString(entry, 'address');
      if (s) candidates.push(s);
    }
  }

  const domains = new Set<string>();
  for (const email of candidates) {
    const domain = email.split('@')[1];
    if (domain) domains.add(domain.toLowerCase());
  }
  return Array.from(domains, (d) => `email_domain:${d}`);
}

/**
 * Generate phone-based blocking keys for Contacts.
 *
 * Mirror of generateEmailBlockingKeys: reads singular `properties.phone`
 * AND plural `properties.phones[]`. Apple-imported contacts surface
 * phones only as `has_phone` relations, so without the plural read they
 * lose phone-area blocking entirely.
 *
 * Emits one `phone_area:<3-digit>` key per unique normalized area code.
 */
export function generatePhoneBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const candidates: string[] = [];
  const single = properties.phone ?? properties.number;
  if (typeof single === 'string') candidates.push(single);
  const arr = properties.phones;
  if (Array.isArray(arr)) {
    for (const entry of arr) {
      const s = extractRelationString(entry, 'number');
      if (s) candidates.push(s);
    }
  }

  const areas = new Set<string>();
  for (const phone of candidates) {
    const normalized = normalizePhone(phone);
    if (normalized.length < 3) continue;
    const areaCode =
      normalized.startsWith('1') && normalized.length >= 4
        ? normalized.substring(1, 4)
        : normalized.substring(0, 3);
    areas.add(areaCode);
  }
  return Array.from(areas, (a) => `phone_area:${a}`);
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
/**
 * Generate LinkedIn-URL blocking keys for Contacts (Story 50.2).
 *
 * Reads `properties.linkedin_url`, canonicalizes it via the Story 50.1
 * normalizer, and emits a single `linkedin_url_norm:<canonical>` key so the
 * blocking stage partitions candidates by profile URL. Non-profile / invalid
 * URLs (company/school/post/empty) yield no key — they must never block.
 */
export function generateLinkedInUrlBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const raw = properties.linkedin_url;
  if (typeof raw !== 'string') return [];
  const canonical = normalizeLinkedInUrlOrNull(raw);
  return canonical ? [`linkedin_url_norm:${canonical}`] : [];
}

export function generateBlockingKeys(
  entity: Partial<Entity> | BlockingKeyEntity,
  type: EntityType
): string[] {
  const properties = entity.properties || {};

  if (type === 'Contact') {
    return [
      ...generateLinkedInUrlBlockingKeys(properties),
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
