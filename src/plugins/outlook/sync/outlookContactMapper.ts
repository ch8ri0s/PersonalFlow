// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Graph contact → engine `RawRecord` — Story 54.2.
 *
 * `$select` is exactly the fields the Outlook consent manifest discloses
 * (names, email addresses, phone numbers, company and job title), plus the
 * delta bookkeeping (`id`, `changeKey`, `parentFolderId`).
 *
 * The payload is a NEUTRAL projection in Apple's raw-record keys
 * (`first_name`, `last_name`, `organization`, `job_title`, `methods`), so
 * both connectors' records read the same downstream. It carries no Graph
 * metadata (`changeKey`, `parentFolderId`, `@odata.*`): the engine's
 * `contentHash` would count those as content and see a change on every
 * cosmetic rewrite. The `changeKey` travels as the event's `remoteVersion`
 * and the folder id as its `remoteRef` instead.
 */
import type { RawRecord } from '../../core/types';

/** Content fields read from Graph — the consent manifest's disclosure. */
export const OUTLOOK_CONTACT_CONTENT_FIELDS = [
  'givenName',
  'surname',
  'displayName',
  'emailAddresses',
  'businessPhones',
  'homePhones',
  'mobilePhone',
  'companyName',
  'jobTitle',
] as const;

/** Every selected field, in `$select` order. */
export const OUTLOOK_CONTACT_SELECT_FIELDS = [
  'id',
  'changeKey',
  'parentFolderId',
  ...OUTLOOK_CONTACT_CONTENT_FIELDS,
] as const;

/** The `$select` value for every contact request. */
export const OUTLOOK_CONTACT_SELECT = OUTLOOK_CONTACT_SELECT_FIELDS.join(',');

export interface GraphEmailAddress {
  name?: string | null;
  address?: string | null;
}

/** A contact as Graph returns it (created, updated, or `@removed`). */
export interface GraphContact {
  id: string;
  changeKey?: string | null;
  parentFolderId?: string | null;
  givenName?: string | null;
  surname?: string | null;
  displayName?: string | null;
  emailAddresses?: GraphEmailAddress[] | null;
  businessPhones?: string[] | null;
  homePhones?: string[] | null;
  mobilePhone?: string | null;
  companyName?: string | null;
  jobTitle?: string | null;
  '@removed'?: { reason?: string };
  [key: string]: unknown;
}

/** One `methods` entry, in Apple's raw-record shape. */
export interface OutlookMethodEntry {
  method_type: 'email' | 'phone';
  value: string;
  label: string;
}

/** True for a delta `@removed` entry (identifier-only tombstone). */
export function isRemovedEntry(entry: GraphContact): boolean {
  return Object.hasOwn(entry, '@removed');
}

/** The entry's `changeKey` when it carries a usable one, else null. */
export function changeKeyOf(entry: GraphContact): string | null {
  return typeof entry.changeKey === 'string' && entry.changeKey.length > 0
    ? entry.changeKey
    : null;
}

/**
 * True when an update entry omits a selected content field, or its
 * `changeKey`. Graph may send only the changed properties; such an entry is
 * refetched in full rather than written as a stub over the stored record.
 * Without a `changeKey` the event would carry no `remoteVersion`, and the
 * engine would later read the record as never present remotely.
 */
export function isPartialEntry(entry: GraphContact): boolean {
  return (
    changeKeyOf(entry) === null ||
    OUTLOOK_CONTACT_CONTENT_FIELDS.some((field) => !Object.hasOwn(entry, field))
  );
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(text).filter((entry): entry is string => entry !== null);
}

function emailMethods(contact: GraphContact): OutlookMethodEntry[] {
  const addresses = Array.isArray(contact.emailAddresses)
    ? contact.emailAddresses
    : [];
  return addresses
    .map((entry) => text(entry?.address)?.toLowerCase() ?? null)
    .filter((address): address is string => address !== null)
    .map((value): OutlookMethodEntry => ({
      method_type: 'email',
      value,
      label: 'other',
    }));
}

function phoneMethods(contact: GraphContact): OutlookMethodEntry[] {
  const mobile = text(contact.mobilePhone);
  return [
    ...stringList(contact.businessPhones).map((value) => ({
      value,
      label: 'business',
    })),
    ...stringList(contact.homePhones).map((value) => ({
      value,
      label: 'home',
    })),
    ...(mobile ? [{ value: mobile, label: 'mobile' }] : []),
  ].map((entry): OutlookMethodEntry => ({ method_type: 'phone', ...entry }));
}

/** Drop repeated `(method_type, value)` pairs, keeping the first label. */
function uniqueMethods(methods: OutlookMethodEntry[]): OutlookMethodEntry[] {
  const seen = new Set<string>();
  return methods.filter((method) => {
    const key = `${method.method_type}:${method.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Map a full Graph contact to the engine's opaque record. When the contact
 * has neither a given name nor a surname, its display name stands in as the
 * first name so the contact is never nameless.
 */
export function toOutlookRawRecord(contact: GraphContact): RawRecord {
  const givenName = text(contact.givenName);
  const surname = text(contact.surname);
  const firstName =
    givenName ?? (surname === null ? text(contact.displayName) : null);
  return {
    ident: contact.id,
    first_name: firstName,
    last_name: surname,
    organization: text(contact.companyName),
    job_title: text(contact.jobTitle),
    methods: uniqueMethods([
      ...emailMethods(contact),
      ...phoneMethods(contact),
    ]),
  };
}
