// SPDX-License-Identifier: EUPL-1.2
/**
 * Deterministic phone matcher for contact search (Story 90.4, FR-L13).
 *
 * Pure functions, no I/O and no model: a query is split into a phone run and
 * the remaining text, the phone run becomes a set of digit "needles", and a
 * stored number matches when one needle is a substring of its digits. So a
 * partial or full number matches in any format ("079 123 45 67",
 * "+41 (79) 123-45-67", "0041791234567", "4567").
 *
 * Not an identity match: `findByPhone` / `kg:search:byPhone` keep their exact
 * semantics (Apple sync and relationship inference depend on them).
 *
 * ReDoS: the input is cut to {@link PHONE_QUERY_MAX_CHARS} before any regex
 * runs, and every pattern uses single character classes with bounded repeats
 * (no nested quantifiers).
 */

import {
  getCountryCallingCode,
  isSupportedCountry,
  type CountryCode,
} from 'libphonenumber-js';
import {
  getSystemDefaultCountry,
  normalizePhoneToE164,
} from './phoneNumberUtils';

/** The parser only looks at this many leading characters of a query. */
export const PHONE_QUERY_MAX_CHARS = 64;

/** A phone run (and every needle) needs at least this many digits. */
export const MIN_PHONE_DIGITS = 4;

/** The phone part of a contact query. */
export interface PhoneQuery {
  /** The phone run as typed, extension removed, trimmed. */
  raw: string;
  /** Every digit of `raw`, in order. */
  digits: string;
}

/** A contact query split into its phone leg and its text leg. */
export interface ParsedContactQuery {
  /** Null when the query has no run of {@link MIN_PHONE_DIGITS}+ digits. */
  phone: PhoneQuery | null;
  /** What the text leg searches; the whole query when `phone` is null. */
  text: string;
}

/**
 * An extension marker plus its digits: `x123`, `ext. 4`, `extension 4`,
 * `#12`, `;ext=5`. Bounded repeats only.
 */
const EXTENSION_SOURCE = String.raw`(?:;\s{0,3}ext\s{0,3}=|ext(?:ension)?\.?|x|#)\s{0,3}\d{1,10}`;

/** An extension at the end of a stored number. */
const TRAILING_EXTENSION = new RegExp(
  String.raw`\s{0,3}${EXTENSION_SOURCE}\s{0,3}$`,
  'i'
);

/** An extension right at the start of the text after a phone run. */
const LEADING_EXTENSION = new RegExp(
  String.raw`^\s{0,3}${EXTENSION_SOURCE}`,
  'i'
);

/** A run of phone characters that starts with a digit (after `+` or `(`). */
const PHONE_RUN = /[+(]?\d[\d\s().\-/]{0,63}/g;

const NON_DIGITS = /\D/g;

function digitsOf(value: string): string {
  return value.replaceAll(NON_DIGITS, '');
}

/**
 * Split a trailing extension off a phone string. Exported so the dedup
 * `phoneKey` can adopt it later instead of growing a second normaliser.
 */
export function splitPhoneExtension(value: string): {
  main: string;
  extension: string | null;
} {
  const input = value.slice(0, PHONE_QUERY_MAX_CHARS * 4);
  const match = TRAILING_EXTENSION.exec(input);
  if (!match) return { main: input.trim(), extension: null };
  return {
    main: input.slice(0, match.index).trim(),
    extension: digitsOf(match[0]),
  };
}

const RUN_BOUNDARY = /[\s,;]/;

/**
 * A run counts only as whole tokens: it starts the window or follows
 * whitespace, and it ends the window, meets whitespace / `,` / `;`, or runs
 * into an extension. So "anna.2024@example.com" and "jdoe2024" have no
 * phone run and reach the text leg intact.
 */
function isStandaloneRun(
  window: string,
  start: number,
  length: number
): boolean {
  const end = start + length;
  const startsToken = start === 0 || RUN_BOUNDARY.test(window[start - 1]);
  const endsToken =
    end === window.length ||
    RUN_BOUNDARY.test(window[end - 1]) ||
    RUN_BOUNDARY.test(window[end]) ||
    LEADING_EXTENSION.test(window.slice(end));
  return startsToken && endsToken;
}

function collapseWhitespace(value: string): string {
  return value.split(/\s+/).filter(Boolean).join(' ');
}

/**
 * Split a search query into its phone run and its text. The phone run is the
 * run of phone characters with the most digits in the first
 * {@link PHONE_QUERY_MAX_CHARS} characters; an extension right after it is
 * dropped. A run below {@link MIN_PHONE_DIGITS} digits is no phone: the text
 * leg then gets the whole query.
 */
export function parseContactQuery(query: string): ParsedContactQuery {
  const fullText = collapseWhitespace(query);
  const window = query.slice(0, PHONE_QUERY_MAX_CHARS);

  let best: { start: number; end: number; digits: string } | null = null;
  for (const match of window.matchAll(PHONE_RUN)) {
    if (!isStandaloneRun(window, match.index, match[0].length)) continue;
    const digits = digitsOf(match[0]);
    if (!best || digits.length > best.digits.length) {
      best = { start: match.index, end: match.index + match[0].length, digits };
    }
  }

  if (!best || best.digits.length < MIN_PHONE_DIGITS) {
    return { phone: null, text: fullText };
  }

  const extension = LEADING_EXTENSION.exec(query.slice(best.end));
  let restStart = best.end + (extension ? extension[0].length : 0);
  // A separator right after the number belongs to it, not to the text leg.
  if (query[restStart] === ',' || query[restStart] === ';') restStart += 1;

  return {
    phone: {
      raw: window.slice(best.start, best.end).trim(),
      digits: best.digits,
    },
    text: collapseWhitespace(
      `${query.slice(0, best.start)} ${query.slice(restStart)}`
    ),
  };
}

function toCountryCode(value: string | null | undefined): CountryCode | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return isSupportedCountry(upper) ? upper : null;
}

/** E.164 digits and national significant number of `raw` read in `country`. */
function parsedNeedles(raw: string, country: CountryCode): string[] {
  const normalized = normalizePhoneToE164(raw, country);
  if (!normalized) return [];
  const e164Digits = digitsOf(normalized.e164);
  const callingCode = getCountryCallingCode(normalized.country);
  return e164Digits.startsWith(callingCode)
    ? [e164Digits, e164Digits.slice(callingCode.length)]
    : [e164Digits];
}

/**
 * The digit needles for a phone query, the union of: the raw digits with a
 * leading `+`/`00` stripped, the raw digits with one trunk `0` stripped, and
 * the E.164 digits plus national number of the query parsed with each
 * `country` and the system country. Needles under {@link MIN_PHONE_DIGITS}
 * digits are dropped.
 */
export function buildPhoneNeedles(
  phone: PhoneQuery,
  countries: readonly (string | null | undefined)[] = []
): string[] {
  const { digits } = phone;
  const needles = new Set<string>();
  needles.add(digits.startsWith('00') ? digits.slice(2) : digits);
  if (digits.startsWith('0')) needles.add(digits.slice(1));

  const regions = new Set<CountryCode>();
  for (const country of countries) {
    const code = toCountryCode(country);
    if (code) regions.add(code);
  }
  regions.add(getSystemDefaultCountry());
  for (const region of regions) {
    for (const needle of parsedNeedles(phone.raw, region)) needles.add(needle);
  }

  return [...needles].filter((needle) => needle.length >= MIN_PHONE_DIGITS);
}

/** The digits of a stored number, extension removed. Unparsed rows included. */
export function storedPhoneDigits(number: string | null | undefined): string {
  if (!number) return '';
  return digitsOf(splitPhoneExtension(number).main);
}

/** True when one needle is a substring of the stored digits. */
export function phoneMatches(
  needles: readonly string[],
  digits: string
): boolean {
  if (!digits) return false;
  return needles.some((needle) => digits.includes(needle));
}
