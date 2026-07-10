// SPDX-License-Identifier: EUPL-1.2
/**
 * Blocking-key generation for contact deduplication (self-contained extract of
 * src/utils/helpers/blockingKeys.ts). Blocking keys partition records into
 * smaller groups before O(n^2) comparison.
 */

export type EntityType = 'Contact' | 'Company';

export interface BlockingKeyEntity {
  properties?: Record<string, unknown>;
}

/** Minimal phone normalization: keep digits only, drop a leading 00. */
function normalizePhone(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

/**
 * Pull a string-like value from a relation entry. Emails/phones may be stored
 * as objects ({address|number, ...}), as { value }, or as plain strings.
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

/** Emit one `email_domain:<domain>` key per unique email domain. */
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

/** Emit one `phone_area:<3-digit>` key per unique normalized area code. */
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

/** Emit `lastname_initial:<first letter of last name>`. */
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
 * Emit `name_prefix:<first 3 lowercased letters of the last name>`.
 *
 * Groups contacts whose surnames share a 3-letter prefix (e.g. "Schmidt" and
 * "Schmitt" both → `name_prefix:sch`), a coarser block than lastname_initial.
 * Surnames shorter than 3 letters use the whole (lowercased) name.
 */
export function generateNamePrefixBlockingKeys(
  properties: Record<string, unknown>
): string[] {
  const keys: string[] = [];
  const lastName = properties.last_name || properties.lastName;
  if (lastName && typeof lastName === 'string' && lastName.length > 0) {
    keys.push(`name_prefix:${lastName.slice(0, 3).toLowerCase()}`);
  }
  return keys;
}

/**
 * Generate blocking keys for an entity.
 *
 * Contact keys: email_domain:{domain}, phone_area:{area}, lastname_initial:{c},
 * name_prefix:{first 3 letters of last name}
 */
export function generateBlockingKeys(
  entity: BlockingKeyEntity,
  type: EntityType
): string[] {
  const properties = entity.properties || {};
  if (type === 'Contact') {
    return [
      ...generateEmailBlockingKeys(properties),
      ...generatePhoneBlockingKeys(properties),
      ...generateLastNameBlockingKeys(properties),
      ...generateNamePrefixBlockingKeys(properties),
    ];
  }
  return [];
}
