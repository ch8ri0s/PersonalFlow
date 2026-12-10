// SPDX-License-Identifier: EUPL-1.2
/**
 * Deterministic lookup detection for plain-language questions (Story 91.5,
 * FR-L19).
 *
 * A question that holds an email address or a phone number is a lookup, not
 * a question for the model: `NLQueryService` answers it with the same
 * matcher as the contacts search box (`searchContacts`, Story 90.4), in every
 * local AI state, and never sends it to the model.
 *
 * Phone: the longest phone run of `parseContactQuery` anywhere in the
 * question with at least {@link MIN_LOOKUP_PHONE_DIGITS} digits (or
 * {@link MIN_BARE_PHONE_DIGITS} when it does not start with `+`, `0` or `(`)
 * that is not date-shaped, so years, dates, year ranges and amounts stay on
 * the plan path. Name lookups are not
 * detected here (that needs a model); they reach the matcher through the
 * plan's `fts` route.
 *
 * Pure, no I/O. ReDoS: the email scan looks at whitespace-split tokens of at
 * most {@link MAX_EMAIL_TOKEN_CHARS} characters, with single character
 * classes and bounded repeats (no nested quantifiers); the phone parser cuts
 * its own input.
 */

import {
  parseContactQuery,
  PHONE_QUERY_MAX_CHARS,
} from '../contacts/phoneQuery';

/** A phone lookup needs at least this many digits (a year has four). */
export const MIN_LOOKUP_PHONE_DIGITS = 6;

/**
 * A run that does not start like a dialled number (`+`, `0`, `(`) needs this
 * many digits, so amounts ("100000", "1 000 000") stay on the plan path.
 */
export const MIN_BARE_PHONE_DIGITS = 8;

/** RFC 5321 caps an address at 254 characters; longer tokens are skipped. */
const MAX_EMAIL_TOKEN_CHARS = 254;

/** local@domain.tld with bounded parts; matched against one token only. */
const EMAIL_TOKEN =
  /^[\p{L}\p{N}._%+'-]{1,64}@[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){1,8}$/u;

/** Punctuation that may wrap an address in prose: `<a@b.c>`, `(a@b.c)?`. */
const LEADING_WRAP = /^[<("'[]{1,3}/;
const TRAILING_WRAP = /[>)"'\],;:!?.]{1,3}$/;
/** A possessive after an address: "anna@example.com's phone". */
const POSSESSIVE = /['’]s$/i;

/** One date: ISO `2024-01-15` or day-month-year `15.01.2024`. */
const DATE = String.raw`(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})`;

/**
 * Shapes a phone run must not be: a date, a date range, a year range
 * (`2023-2024`, `2023 2024`), month-year (`01/2024`) and year-month
 * (`2024/01`). Each is anchored with bounded repeats.
 */
const DATE_SHAPES: readonly RegExp[] = [
  new RegExp(`^${DATE}$`),
  new RegExp(String.raw`^${DATE}\s{0,3}[-/–]\s{0,3}${DATE}$`),
  /^\d{4}\s{0,3}[-/–]\s{0,3}\d{4}$/,
  /^\d{4}\s{1,3}\d{4}$/,
  /^\d{1,2}[-/.]\d{4}$/,
  /^\d{4}[-/.]\d{1,2}$/,
];

/** Question marks never belong to a number; "who has 079 123 45 67?" counts. */
const QUESTION_PUNCTUATION = /[?!¿¡]/g;

/** Characters before which a phone run may start (token boundary). */
const RUN_BOUNDARY = /[\s,;]/;

function findEmail(question: string): string | null {
  for (const rawToken of question.split(/\s+/)) {
    if (!rawToken.includes('@')) continue;
    if (rawToken.length > MAX_EMAIL_TOKEN_CHARS + 8) continue;
    const token = rawToken
      .replace(LEADING_WRAP, '')
      .replace(TRAILING_WRAP, '')
      .replace(POSSESSIVE, '')
      .replace(TRAILING_WRAP, '');
    if (token.length <= MAX_EMAIL_TOKEN_CHARS && EMAIL_TOKEN.test(token)) {
      return token;
    }
  }
  return null;
}

function isDateShaped(raw: string): boolean {
  const compact = raw.trim();
  return DATE_SHAPES.some((shape) => shape.test(compact));
}

/** True when a phone run can begin at `index`: a digit, or `+`/`(` before one, at a token start. */
function canStartRun(text: string, index: number): boolean {
  if (index > 0 && !RUN_BOUNDARY.test(text[index - 1])) return false;
  const ch = text[index];
  if (ch >= '0' && ch <= '9') return true;
  const next = text[index + 1];
  return (ch === '+' || ch === '(') && next >= '0' && next <= '9';
}

function isPhoneLookup(raw: string, digits: string): boolean {
  if (digits.length < MIN_LOOKUP_PHONE_DIGITS) return false;
  const dialled = /^[+0(]/.test(raw);
  if (!dialled && digits.length < MIN_BARE_PHONE_DIGITS) return false;
  return !isDateShaped(raw);
}

/**
 * The phone run with the most digits anywhere in the question.
 * `parseContactQuery` reads only its first {@link PHONE_QUERY_MAX_CHARS}
 * characters, so it is run on a window at every position a run can start;
 * each window is bounded, so the scan stays linear in the question length.
 */
function findPhone(question: string): string | null {
  const text = question.replaceAll(QUESTION_PUNCTUATION, ' ');
  let best: { raw: string; digits: string } | null = null;
  let i = 0;
  while (i < text.length) {
    if (!canStartRun(text, i)) {
      i += 1;
      continue;
    }
    const window = text.slice(i, i + PHONE_QUERY_MAX_CHARS);
    const { phone } = parseContactQuery(window);
    // A run that starts here is taken whole: its tail ("000 000" of
    // "1 000 000") is never a candidate of its own.
    const startsHere = !!phone && window.startsWith(phone.raw);
    if (
      phone &&
      isPhoneLookup(phone.raw, phone.digits) &&
      (!best || phone.digits.length > best.digits.length)
    ) {
      best = phone;
    }
    i += startsHere ? phone.raw.length : 1;
  }
  return best ? best.raw : null;
}

/**
 * The lookup term of a question — its email address, else its phone run as
 * typed (`phone.raw`) — or null when the question is not a lookup.
 */
export function findLookupTerm(question: string): string | null {
  return findEmail(question) ?? findPhone(question);
}
