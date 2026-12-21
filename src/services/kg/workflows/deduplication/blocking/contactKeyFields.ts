// SPDX-License-Identifier: EUPL-1.2
/**
 * Shape-tolerant extraction of the contact fields that blocking keys are
 * computed from, plus the SQL mirror of the email/phone extraction that the
 * historical sweep uses to find blocking-key rows missing a key.
 *
 * Contacts reach the KG in two shapes. Some callers send singular `email` /
 * `phone` strings. The main creation callers send plural `emails[]` /
 * `phones[]` lists: Outlook/Apple sync (`buildContactSyncCreation`), the
 * manual contact form (`contactCRUDHandlers`) and LinkedIn capture
 * (`routeSingleCapture`). Stored `properties` keep whatever shape the caller
 * sent. List elements are `{ address }` (email) / `{ number }` (phone)
 * objects, a generic `{ value }` object, or bare strings.
 *
 * Resolution order for one field:
 *  1. the singular string, when it is blockable;
 *  2. else the first blockable list element flagged `is_primary` /
 *     `isPrimary`;
 *  3. else the first blockable list element.
 *
 * "Blockable" means the match-side normalizer turns the value into a
 * non-empty key, so a blank/garbage primary never hides a usable secondary.
 *
 * The JS extractors and the SQL fragments below must agree on which
 * properties yield a non-null key, otherwise the sweep's repair pass either
 * misses rows or re-selects the same row on every run. The parity is pinned
 * by `tests/unit/services/kg/workflows/deduplication/blocking/contactKeyFields.test.ts`.
 *
 * @module deduplication/blocking/contactKeyFields
 */
import {
  EmailNormalizer,
  PhoneNormalizer,
} from '../../../../../shared/matching/normalize';

/**
 * Backend snake_case field names, matching
 * `ContactCreationWorkflowOptions['contact_data']`. The ContactWorkflowFacade
 * tap passes `contact_data` straight through without a translation layer, so
 * both the singular and the plural email/phone shapes arrive here. All fields
 * are optional; missing, empty or unusable input yields a null key for that
 * field.
 */
export interface BlockingKeyComputeInput {
  email?: string;
  /** Plural shape: strings or `{ address | value, is_primary? }` objects. */
  emails?: readonly unknown[];
  phone?: string;
  /** Plural shape: strings or `{ number | value, is_primary? }` objects. */
  phones?: readonly unknown[];
  first_name?: string;
  last_name?: string;
  name?: string;
  company?: string;
  linkedin_url?: string;
  properties?: Record<string, unknown>;
}

/** Any record that may carry a singular and/or plural email. */
export interface EmailFieldSource {
  readonly email?: unknown;
  readonly emails?: unknown;
}

/** Any record that may carry a singular and/or plural phone. */
export interface PhoneFieldSource {
  readonly phone?: unknown;
  readonly phones?: unknown;
}

const emailNormalizer = new EmailNormalizer();
const phoneNormalizer = new PhoneNormalizer();

/** Object keys tried, in order, on a list element. Mirrored in the SQL below. */
const EMAIL_ELEMENT_KEYS = ['address', 'value'] as const;
const PHONE_ELEMENT_KEYS = ['number', 'value'] as const;

function isBlockableEmail(value: unknown): value is string {
  return typeof value === 'string' && emailNormalizer.normalize(value) !== '';
}

function isBlockablePhone(value: unknown): value is string {
  return typeof value === 'string' && phoneNormalizer.normalize(value) !== '';
}

function isFlaggedPrimary(element: unknown): boolean {
  if (!element || typeof element !== 'object') return false;
  const flags = element as { is_primary?: unknown; isPrimary?: unknown };
  return Boolean(flags.is_primary || flags.isPrimary);
}

function elementValue(
  element: unknown,
  keys: readonly string[],
  isBlockable: (value: unknown) => value is string
): string | undefined {
  if (isBlockable(element)) return element;
  if (!element || typeof element !== 'object') return undefined;
  const record = element as Record<string, unknown>;
  for (const key of keys) {
    const candidate = record[key];
    if (isBlockable(candidate)) return candidate;
  }
  return undefined;
}

function pickFromList(
  list: unknown,
  keys: readonly string[],
  isBlockable: (value: unknown) => value is string
): string | undefined {
  if (!Array.isArray(list)) return undefined;
  let first: string | undefined;
  for (const element of list) {
    const value = elementValue(element, keys, isBlockable);
    if (value === undefined) continue;
    if (isFlaggedPrimary(element)) return value;
    first ??= value;
  }
  return first;
}

/** The email a blocking key is computed from (see module doc for order). */
export function extractEmail(source: EmailFieldSource): string | undefined {
  if (isBlockableEmail(source.email)) return source.email;
  return pickFromList(source.emails, EMAIL_ELEMENT_KEYS, isBlockableEmail);
}

/**
 * DW-359: the email {@link extractEmail} would pick, in the same precedence
 * order, once the `ignore`d addresses are dropped (dedup scoring passes the
 * role-mailbox check); undefined when none is left.
 */
export function extractEmailExcluding(
  source: EmailFieldSource,
  ignore: (email: string) => boolean
): string | undefined {
  const usable = (value: unknown): value is string =>
    isBlockableEmail(value) && !ignore(value);
  if (usable(source.email)) return source.email;
  return pickFromList(source.emails, EMAIL_ELEMENT_KEYS, usable);
}

/** The phone a blocking key is computed from (see module doc for order). */
export function extractPhone(source: PhoneFieldSource): string | undefined {
  if (isBlockablePhone(source.phone)) return source.phone;
  return pickFromList(source.phones, PHONE_ELEMENT_KEYS, isBlockablePhone);
}

function allFromSource(
  single: unknown,
  list: unknown,
  keys: readonly string[],
  isBlockable: (value: unknown) => value is string
): string[] {
  const values: string[] = [];
  if (isBlockable(single)) values.push(single);
  if (Array.isArray(list)) {
    for (const element of list) {
      const value = elementValue(element, keys, isBlockable);
      if (value !== undefined) values.push(value);
    }
  }
  return values;
}

/**
 * DW-340: every blockable email of a record — the singular one and each
 * list element — raw (not normalised), in that order, duplicates kept.
 */
export function extractAllEmails(source: EmailFieldSource): string[] {
  return allFromSource(
    source.email,
    source.emails,
    EMAIL_ELEMENT_KEYS,
    isBlockableEmail
  );
}

/** DW-340: every blockable phone of a record (see `extractAllEmails`). */
export function extractAllPhones(source: PhoneFieldSource): string[] {
  return allFromSource(
    source.phone,
    source.phones,
    PHONE_ELEMENT_KEYS,
    isBlockablePhone
  );
}

/**
 * The primary-flagged blockable element of a list, else its only blockable
 * value (several elements normalizing to the same key count as one), else
 * undefined. DW-298: how a contact's Email/Phone entities win over its
 * properties — several unflagged entities name no winner. Several flagged
 * elements (a merge survivor keeps its own primary and gets the loser's):
 * the oldest `created_at` wins, ties broken by the lowest normalised value,
 * so the pick never depends on read order.
 */
function pickPrimaryOrOnly(
  list: unknown,
  keys: readonly string[],
  isBlockable: (value: unknown) => value is string,
  normalize: (value: string) => string
): string | undefined {
  if (!Array.isArray(list)) return undefined;
  const byKey = new Map<string, string>();
  let primary: { value: string; key: string; createdAt: string } | undefined;
  for (const element of list) {
    const value = elementValue(element, keys, isBlockable);
    if (value === undefined) continue;
    const key = normalize(value);
    if (isFlaggedPrimary(element)) {
      const createdAt = createdAtOf(element);
      if (
        !primary ||
        createdAt < primary.createdAt ||
        (createdAt === primary.createdAt && key < primary.key)
      ) {
        primary = { value, key, createdAt };
      }
      continue;
    }
    if (!byKey.has(key)) byKey.set(key, value);
  }
  if (primary) return primary.value;
  return byKey.size === 1 ? [...byKey.values()][0] : undefined;
}

/** An element's `created_at` string, `''` (sorts first) when absent. */
function createdAtOf(element: unknown): string {
  const value = (element as { created_at?: unknown }).created_at;
  return typeof value === 'string' ? value : '';
}

/** See {@link pickPrimaryOrOnly}: the primary or only email of a list. */
export function extractPrimaryOrOnlyEmail(list: unknown): string | undefined {
  return pickPrimaryOrOnly(list, EMAIL_ELEMENT_KEYS, isBlockableEmail, (v) =>
    emailNormalizer.normalize(v)
  );
}

/** See {@link pickPrimaryOrOnly}: the primary or only phone of a list. */
export function extractPrimaryOrOnlyPhone(list: unknown): string | undefined {
  return pickPrimaryOrOnly(list, PHONE_ELEMENT_KEYS, isBlockablePhone, (v) =>
    phoneNormalizer.normalize(v)
  );
}

/** One side of a {@link pickSharedValue} comparison. */
interface SharedValueSide {
  /** The side's precedence value (the one its key row holds). */
  pick: string | undefined;
  /** Every blockable value of the side, raw. */
  all: readonly string[];
}

/** DW-347: the shared value as each side holds it (raw, not normalised). */
export interface SharedValue {
  a: string;
  b: string;
}

/**
 * A side's raw values by normalised key — its precedence value first, so a
 * key it holds in several spellings maps to the one its key row holds, then
 * the first spelling in list order.
 */
function rawByKey(
  side: SharedValueSide,
  normalize: (value: string) => string
): Map<string, string> {
  const byKey = new Map<string, string>();
  const values = side.pick === undefined ? side.all : [side.pick, ...side.all];
  for (const value of values) {
    const key = normalize(value);
    if (key && !byKey.has(key)) byKey.set(key, value);
  }
  return byKey;
}

/**
 * DW-347: a value both sides carry once normalised, else undefined. The
 * key of a side's precedence value wins when it is shared (A's, then B's);
 * otherwise the lowest shared normalised key, so the pick never depends on
 * read order. Returns each side's OWN raw spelling of that key, so the
 * matcher still compares the two real strings.
 */
function pickSharedValue(
  a: SharedValueSide,
  b: SharedValueSide,
  normalize: (value: string) => string
): SharedValue | undefined {
  const rawA = rawByKey(a, normalize);
  const rawB = rawByKey(b, normalize);
  const isShared = (key: string) => rawA.has(key) && rawB.has(key);
  const atKey = (key: string): SharedValue => ({
    a: rawA.get(key) as string,
    b: rawB.get(key) as string,
  });
  for (const pick of [a.pick, b.pick]) {
    if (pick === undefined) continue;
    const key = normalize(pick);
    if (isShared(key)) return atKey(key);
  }
  const shared = [...rawA.keys()].filter(isShared);
  if (shared.length === 0) return undefined;
  return atKey(shared.reduce((min, key) => (key < min ? key : min), shared[0]));
}

/** A side's precedence email and full list, minus the ignored addresses. */
function emailSide(
  source: EmailFieldSource,
  ignore: ((email: string) => boolean) | undefined
): SharedValueSide {
  const pick = extractEmail(source);
  const all = extractAllEmails(source);
  if (!ignore) return { pick, all };
  return {
    pick: pick !== undefined && ignore(pick) ? undefined : pick,
    all: all.filter((email) => !ignore(email)),
  };
}

/**
 * DW-347: an email both records carry, normalised the way the `emailNorms`
 * child keys are (see {@link pickSharedValue} for the pick), else undefined.
 * DW-359: `ignore` drops addresses from both sides before the pick (dedup
 * scoring passes the role-mailbox check); blocking never passes it.
 */
export function extractSharedEmail(
  a: EmailFieldSource,
  b: EmailFieldSource,
  ignore?: (email: string) => boolean
): SharedValue | undefined {
  return pickSharedValue(emailSide(a, ignore), emailSide(b, ignore), (value) =>
    emailNormalizer.normalize(value)
  );
}

/** DW-347: a phone both records carry, E.164-normalised (see above). */
export function extractSharedPhone(
  a: PhoneFieldSource,
  b: PhoneFieldSource
): SharedValue | undefined {
  return pickSharedValue(
    { pick: extractPhone(a), all: extractAllPhones(a) },
    { pick: extractPhone(b), all: extractAllPhones(b) },
    (value) => phoneNormalizer.normalize(value)
  );
}

/** `linkedin_url`, else the camelCase `linkedinUrl` some writers stored. */
export function extractLinkedInUrl(
  props: Record<string, unknown>
): string | undefined {
  const value = props.linkedin_url ?? props.linkedinUrl;
  return typeof value === 'string' ? value : undefined;
}

function stringField(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Parse an entity's `properties` JSON column into a plain object. Missing,
 * malformed or non-object JSON yields `{}` so one bad row never throws.
 */
export function parseContactProperties(
  raw: string | null | undefined
): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * The flat contact fields blocking and matching need, read from an entity's
 * parsed `properties` JSON.
 */
export function extractContactFields(
  props: Record<string, unknown>
): BlockingKeyComputeInput {
  return {
    email: extractEmail(props),
    phone: extractPhone(props),
    first_name: stringField(props.first_name),
    last_name: stringField(props.last_name),
    company: stringField(props.company),
    linkedin_url: extractLinkedInUrl(props),
  };
}

/**
 * DW-358: the fields a contact is SCORED on when only its properties are at
 * hand — {@link extractContactFields} plus every blockable email/phone, so
 * the pair builder can find an address two contacts share even when it is
 * not either side's precedence value. Used by the creation-time check (the
 * new contact is not persisted) and by the scan for a side with no stored
 * row.
 */
export function extractScoringFields(
  props: Record<string, unknown>
): BlockingKeyComputeInput {
  return {
    ...extractContactFields(props),
    emails: extractAllEmails(props),
    phones: extractAllPhones(props),
  };
}

/*
 * SQL mirrors of `extractEmail` / `extractPhone` — boolean expressions that
 * are true when the entity's `properties` would yield a non-null
 * `email_norm` / `phone_e164`. Both expect the entity row aliased as `e`.
 *
 * - `json_valid` gates every JSON call through CASE (which, unlike AND,
 *   guarantees evaluation order): SQLite JSON functions RAISE on malformed
 *   JSON, so one bad row would otherwise abort the whole batch query.
 * - List elements are read through `el.value` and nested CASEs, so no JSON
 *   function ever runs on a bare-string element.
 * - Email: the email normalizer trims, then is non-empty for any non-blank
 *   value. `trim()` gets JavaScript's full `String.prototype.trim` set
 *   (SQLite's default trims only U+0020).
 * - Phone: the phone normalizer drops everything from the first extension
 *   marker (`ext`/`extension`, `x`, `#`, `poste`, tried in that order), then
 *   keeps digits only. The CASE below mirrors that marker order so a value
 *   like `ext 12` is not reported as blockable.
 */
const BLOCKABLE_EMAIL_VALUES_SQL = `
    SELECT json_extract(e.properties, '$.email') AS v
     WHERE json_type(e.properties, '$.email') = 'text'
    UNION ALL
    SELECT CASE
             WHEN k.path = '$' THEN
               CASE WHEN el.type = 'text' THEN el.value END
             WHEN el.type = 'object' THEN
               CASE WHEN json_type(el.value, k.path) = 'text'
                    THEN json_extract(el.value, k.path) END
           END
      FROM json_each(e.properties, '$.emails') AS el
     CROSS JOIN (SELECT '$' AS path
                 UNION ALL SELECT '$.address'
                 UNION ALL SELECT '$.value') AS k
     WHERE json_type(e.properties, '$.emails') = 'array'`;

const BLOCKABLE_PHONE_VALUES_SQL = `
    SELECT json_extract(e.properties, '$.phone') AS v
     WHERE json_type(e.properties, '$.phone') = 'text'
    UNION ALL
    SELECT CASE
             WHEN k.path = '$' THEN
               CASE WHEN el.type = 'text' THEN el.value END
             WHEN el.type = 'object' THEN
               CASE WHEN json_type(el.value, k.path) = 'text'
                    THEN json_extract(el.value, k.path) END
           END
      FROM json_each(e.properties, '$.phones') AS el
     CROSS JOIN (SELECT '$' AS path
                 UNION ALL SELECT '$.number'
                 UNION ALL SELECT '$.value') AS k
     WHERE json_type(e.properties, '$.phones') = 'array'`;

/** True when `e.properties` carries an email that yields a non-null key. */
export const HAS_BLOCKABLE_EMAIL_SQL = `
  CASE WHEN json_valid(e.properties) THEN EXISTS (
    SELECT 1 FROM (${BLOCKABLE_EMAIL_VALUES_SQL})
     WHERE trim(v, char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194,
                        8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232,
                        8233, 8239, 8287, 12288, 65279)) <> ''
  ) ELSE 0 END`;

/** True when `e.properties` carries a phone that yields a non-null key. */
export const HAS_BLOCKABLE_PHONE_SQL = `
  CASE WHEN json_valid(e.properties) THEN EXISTS (
    SELECT 1 FROM (${BLOCKABLE_PHONE_VALUES_SQL})
     WHERE (CASE
              WHEN instr(lower(v), 'ext') > 0
                THEN substr(v, 1, instr(lower(v), 'ext') - 1)
              WHEN instr(v, 'x') > 0 THEN substr(v, 1, instr(v, 'x') - 1)
              WHEN instr(v, '#') > 0 THEN substr(v, 1, instr(v, '#') - 1)
              WHEN instr(lower(v), 'poste') > 0
                THEN substr(v, 1, instr(lower(v), 'poste') - 1)
              ELSE v
            END) GLOB '*[0-9]*'
  ) ELSE 0 END`;
