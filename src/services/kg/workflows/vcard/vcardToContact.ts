// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — one parsed vCard → bulk-import contact data.
 *
 * Output keys are the ones `ContactRelationsOrchestrator` reads: the primary
 * email/phone in singular `email`/`phone`, every other one in
 * `emails[{address,type,is_primary}]` / `phones[{number,type,is_primary}]`
 * (never the same value in both), plus `company`, `job_title`, `notes`,
 * structured `addresses` and `location` (from the first address).
 *
 * Phones stay as written: the orchestrator normalises them to E.164 with the
 * system country fallback. PHOTO and CATEGORIES are not carried; a
 * `KIND:group` / `X-ADDRESSBOOKSERVER-KIND:group` card is reported as a group.
 */

import { normalizePhoneToE164 } from '../../contacts/phoneNumberUtils';
import {
  splitComponents,
  unescapeValue,
  type VCard,
  type VCardProperty,
} from './vcardParser';

export type VCardEmailType = 'work' | 'personal' | 'other';
export type VCardPhoneType = 'mobile' | 'work' | 'home' | 'other';

export interface VCardEmail {
  address: string;
  type: VCardEmailType;
  is_primary: boolean;
}

export interface VCardPhone {
  number: string;
  type: VCardPhoneType;
  is_primary: boolean;
}

export interface VCardAddress {
  type?: string;
  po_box?: string;
  extended?: string;
  street?: string;
  city?: string;
  region?: string;
  postal_code?: string;
  country?: string;
}

export interface VCardContactData {
  first_name?: string;
  last_name?: string;
  email?: string;
  emails?: VCardEmail[];
  phone?: string;
  phones?: VCardPhone[];
  company?: string;
  job_title?: string;
  notes?: string;
  addresses?: VCardAddress[];
  location?: string;
}

/**
 * A card ready for the collapse step. `all_emails` / `all_phones` keep every
 * value with the primary first, so entries can be merged before the final
 * singular/array split (`toContactData`).
 */
export interface VCardContactDraft {
  display_name: string;
  /** True when `first_name` is the email/phone stand-in (no name on card). */
  unnamed?: boolean;
  first_name?: string;
  last_name?: string;
  all_emails: Array<{ address: string; type: VCardEmailType }>;
  all_phones: Array<{ number: string; type: VCardPhoneType }>;
  company?: string;
  job_title?: string;
  notes?: string;
  addresses: VCardAddress[];
  uid?: string;
}

export type VCardMapResult =
  | { kind: 'contact'; draft: VCardContactDraft }
  | { kind: 'group'; name: string }
  | { kind: 'no_name'; name?: string };

function values(card: VCard, name: string): VCardProperty[] {
  return card.properties.filter((p) => p.name === name);
}

function firstText(card: VCard, name: string): string | undefined {
  for (const property of values(card, name)) {
    const text = unescapeValue(property.raw_value).trim();
    if (text) return text;
  }
  return undefined;
}

function isPreferred(property: VCardProperty): boolean {
  return (
    property.types.includes('pref') ||
    (property.params.PREF ?? []).some((v) => v.trim() === '1')
  );
}

/** Preferred values first, document order otherwise. */
function preferredFirst(properties: VCardProperty[]): VCardProperty[] {
  return [
    ...properties.filter(isPreferred),
    ...properties.filter((p) => !isPreferred(p)),
  ];
}

function emailType(types: string[]): VCardEmailType {
  if (types.includes('work')) return 'work';
  if (types.includes('home') || types.includes('personal')) return 'personal';
  return 'other';
}

function phoneType(types: string[]): VCardPhoneType {
  if (types.includes('cell') || types.includes('mobile')) return 'mobile';
  if (types.includes('work')) return 'work';
  if (types.includes('home')) return 'home';
  return 'other';
}

function readEmails(card: VCard): VCardContactDraft['all_emails'] {
  const seen = new Set<string>();
  const out: VCardContactDraft['all_emails'] = [];
  for (const property of preferredFirst(values(card, 'EMAIL'))) {
    const address = unescapeValue(property.raw_value)
      .replace(/^mailto:/i, '')
      .trim()
      .toLowerCase();
    // Placeholders like `n/a` or `-` are not addresses (and must not
    // become collapse keys that join unrelated people).
    if (!address.includes('@') || seen.has(address)) continue;
    seen.add(address);
    out.push({ address, type: emailType(property.types) });
  }
  return out;
}

/** `tel:+1-555-0100;ext=12` (4.0 URI) → `+1-555-0100;ext=12` → number. */
function cleanPhone(raw: string): string {
  return unescapeValue(raw)
    .replace(/^tel:/i, '')
    .replace(/;ext=/i, ' ext. ')
    .trim();
}

/**
 * Extension marker at the end of an already whitespace-collapsed, trimmed
 * number. No leading `\s*`, so it cannot backtrack over a whitespace run.
 */
const PHONE_EXTENSION = /(?:;?ext[.=]?|x|#) ?(\d+)$/i;
/** Longer "numbers" are not phone numbers; skip them for collapsing. */
const MAX_PHONE_KEY_INPUT = 64;

/**
 * E.164 (or digits) plus the extension when there is one, so colleagues on
 * one switchboard number with different extensions stay separate.
 */
export function phoneKey(raw: string): string | null {
  if (raw.length > MAX_PHONE_KEY_INPUT) return null;
  const number = raw.replaceAll(/\s+/g, ' ').trim();
  const ext = PHONE_EXTENSION.exec(number);
  const main = ext ? number.slice(0, ext.index).trim() : number;
  const suffix = ext ? `;ext=${ext[1]}` : '';
  const e164 = normalizePhoneToE164(main)?.e164;
  if (e164) return `phone:${e164}${suffix}`;
  const digits = main.replaceAll(/\D/g, '');
  return digits.length >= 6 ? `phone:${digits}${suffix}` : null;
}

function readPhones(card: VCard): VCardContactDraft['all_phones'] {
  const seen = new Set<string>();
  const out: VCardContactDraft['all_phones'] = [];
  for (const property of preferredFirst(values(card, 'TEL'))) {
    const number = cleanPhone(property.raw_value);
    // Same key as the cross-entry collapse, so `+41 79…` and `079…` on one
    // card never land in both `phone` and `phones[]`.
    const key = phoneKey(number) ?? number.replaceAll(/[^\d+]/g, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ number, type: phoneType(property.types) });
  }
  return out;
}

function readAddresses(card: VCard): VCardAddress[] {
  const out: VCardAddress[] = [];
  for (const property of values(card, 'ADR')) {
    const [po_box, extended, street, city, region, postal_code, country] =
      splitComponents(property.raw_value).map((part) => part.trim());
    const address: VCardAddress = {};
    const fields = {
      po_box,
      extended,
      street,
      city,
      region,
      postal_code,
      country,
    };
    for (const [key, value] of Object.entries(fields)) {
      if (value) address[key as keyof VCardAddress] = value;
    }
    if (Object.keys(address).length === 0) continue;
    const type = property.types.find((t) => t !== 'pref');
    if (type) address.type = type;
    out.push(address);
  }
  return out;
}

function readNotes(card: VCard): string | undefined {
  const notes = values(card, 'NOTE')
    .map((p) => unescapeValue(p.raw_value).trim())
    .filter((text) => text !== '');
  return notes.length > 0 ? notes.join('\n\n') : undefined;
}

function readName(card: VCard): { first?: string; last?: string } {
  const n = values(card, 'N')[0];
  if (n) {
    const [family = '', given = '', additional = ''] = splitComponents(
      n.raw_value
    ).map((part) => part.trim());
    const first = [given, additional].filter(Boolean).join(' ');
    if (first || family) {
      return {
        ...(first ? { first } : {}),
        ...(family ? { last: family } : {}),
      };
    }
  }
  const fn = firstText(card, 'FN');
  if (!fn) return {};
  const space = fn.indexOf(' ');
  if (space < 0) return { first: fn };
  return { first: fn.slice(0, space), last: fn.slice(space + 1).trim() };
}

function isGroup(card: VCard): boolean {
  const kind =
    firstText(card, 'KIND') ?? firstText(card, 'X-ADDRESSBOOKSERVER-KIND');
  return kind?.toLowerCase() === 'group';
}

/** Drop keys whose value is undefined, empty or false (optional fields). */
export function definedOnly<T extends Record<string, unknown>>(
  fields: T
): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '' && value !== false) {
      out[key as keyof T] = value as T[keyof T];
    }
  }
  return out;
}

function fallbackFirstName(
  name: { first?: string; last?: string },
  emails: VCardContactDraft['all_emails'],
  phones: VCardContactDraft['all_phones']
): string | undefined {
  if (name.first || name.last) return name.first;
  // No name: the email, then the phone, stands in as the first name.
  return emails[0]?.address ?? phones[0]?.number;
}

/** N components (family;given;…) joined with spaces, empty ones dropped. */
function structuredName(card: VCard): string {
  const n = values(card, 'N')[0];
  if (!n) return '';
  return splitComponents(n.raw_value)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
}

/** Map one card. Never throws. */
export function mapVCard(card: VCard): VCardMapResult {
  if (isGroup(card)) {
    return {
      kind: 'group',
      name: firstText(card, 'FN') ?? structuredName(card),
    };
  }

  const all_emails = readEmails(card);
  const all_phones = readPhones(card);
  const name = readName(card);
  const company = splitComponents(
    values(card, 'ORG')[0]?.raw_value ?? ''
  )[0]?.trim();

  const first_name = fallbackFirstName(name, all_emails, all_phones);
  if (!first_name && !name.last) {
    return { kind: 'no_name', ...definedOnly({ name: company }) };
  }

  const display_name =
    firstText(card, 'FN') ?? [first_name, name.last].filter(Boolean).join(' ');

  return {
    kind: 'contact',
    draft: {
      display_name,
      all_emails,
      all_phones,
      addresses: readAddresses(card),
      ...definedOnly({
        unnamed: !name.first && !name.last,
        first_name,
        last_name: name.last,
        company,
        job_title: firstText(card, 'TITLE'),
        notes: readNotes(card),
        uid: firstText(card, 'UID'),
      }),
    },
  };
}

function locationOf(address: VCardAddress | undefined): string | undefined {
  if (!address) return undefined;
  const parts = [address.city, address.region, address.country].filter(Boolean);
  if (parts.length > 0) return parts.join(', ');
  return address.street;
}

/** Final split: primary in the singular field, the rest in the array. */
export function toContactData(draft: VCardContactDraft): VCardContactData {
  const [primaryEmail, ...otherEmails] = draft.all_emails;
  const [primaryPhone, ...otherPhones] = draft.all_phones;
  const location = locationOf(draft.addresses[0]);
  const data: VCardContactData = {};
  if (draft.first_name) data.first_name = draft.first_name;
  if (draft.last_name) data.last_name = draft.last_name;
  if (primaryEmail) data.email = primaryEmail.address;
  if (otherEmails.length > 0) {
    data.emails = otherEmails.map((e) => ({ ...e, is_primary: false }));
  }
  if (primaryPhone) data.phone = primaryPhone.number;
  if (otherPhones.length > 0) {
    data.phones = otherPhones.map((p) => ({ ...p, is_primary: false }));
  }
  if (draft.company) data.company = draft.company;
  if (draft.job_title) data.job_title = draft.job_title;
  if (draft.notes) data.notes = draft.notes;
  if (draft.addresses.length > 0) data.addresses = draft.addresses;
  if (location) data.location = location;
  return data;
}
