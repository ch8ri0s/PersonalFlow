// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4, D8: the two detectors behind "free text never carries a
 * redacted kind". Both are deliberately coarse so they fail closed by
 * construction: they over-match rather than parse. Linear time: one pass
 * by code point after one shared pre-pass; every regex is a character
 * class tested once per code point or applied as a single global replace.
 *
 * Pre-pass ({@link normalizeForDetection}): NFKC, then delete every
 * default-ignorable code point, format character and combining mark, then
 * map the dot-like full stops (U+3002, U+FF61, U+FF0E) to `.`.
 *
 * Scope: contact details a person wrote into free text by accident or
 * habit. Deliberate obfuscation of a value in the user's own data is out of
 * scope (whoever obfuscates it already knows it) and is a documented
 * residual (spec R5), not something to keep patching here.
 */

/**
 * Removed before detection: default-ignorable code points (format
 * characters, variation selectors, fillers such as U+3164) and combining
 * marks, so none of them ends a run or counts toward the separator cap.
 */
const IGNORABLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{M}]/gu;
/** Full stops that read as a domain dot. */
const DOT_LIKE = /[\u3002\uFF61\uFF0E]/g;
const LETTER = /^\p{L}$/u;
const DIGIT = /^\p{Nd}$/u;
const SPACE = /^\s$/u;

/** At most this many non-digit, non-letter characters in a row join digits. */
const MAX_JOINING_SEPARATORS = 2;
/** A run with at least this many digits carries a phone number. */
const PHONE_MIN_DIGITS = 8;

/** The shared pre-pass of both detectors. */
export function normalizeForDetection(text: string): string {
  return text
    .normalize('NFKC')
    .replaceAll(IGNORABLE, '')
    .replaceAll(DOT_LIKE, '.');
}

/**
 * True when `value` holds an email address: an `@` with at least one
 * non-space character before it and a `.` somewhere in the non-space run
 * after it. No finer parsing (over-matches `a@b.`, misses `kim at example
 * dot org`).
 */
export function containsEmailAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return normalizedHasEmail(normalizeForDetection(value));
}

function normalizedHasEmail(text: string): boolean {
  let token = '';
  for (const char of `${text} `) {
    if (!SPACE.test(char)) {
      token += char;
      continue;
    }
    const at = token.indexOf('@');
    if (at > 0 && token.includes('.', at + 1)) return true;
    token = '';
  }
  return false;
}

/** Exactly one date: `2026-11-23`, `2026.11.23`, `23.11.2026`, `11/23/2026`. */
function isLoneDate(run: string): boolean {
  const parts = run.split(/[-./]/);
  if (parts.length !== 3 || !/^[\d./-]+$/.test(run)) return false;
  const separators = run.replaceAll(/\d/g, '');
  // Two separators (three parts): both the same character.
  if (separators !== separators.charAt(0).repeat(2)) return false;
  const lengths = parts.map((part) => part.length).join('-');
  return lengths === '4-2-2' || lengths === '2-2-4';
}

/**
 * Exactly one time of an ISO timestamp: `09:30`, `09:30:00`, `09:30:00.000`
 * (HH < 24, MM < 60, SS < 60, at most 3 fraction digits).
 */
function isLoneTime(run: string): boolean {
  const [clock, fraction, ...rest] = run.split('.');
  if (rest.length > 0) return false;
  if (fraction !== undefined && !/^\d{1,3}$/.test(fraction)) return false;
  const parts = clock.split(':');
  if (parts.length !== 2 && parts.length !== 3) return false;
  if (fraction !== undefined && parts.length !== 3) return false;
  if (!parts.every((part) => /^\d{2}$/.test(part))) return false;
  const [hours, ...rest60] = parts.map(Number);
  return hours < 24 && rest60.every((value) => value < 60);
}

/** One scanned digit run: its text (first to last digit) and digit count. */
interface DigitRun {
  text: string;
  digits: number;
  /** The run is directly preceded by `+`: never exempt. */
  plus: boolean;
}

function isPhoneCarrying(run: DigitRun): boolean {
  if (run.digits < PHONE_MIN_DIGITS) return false;
  if (run.plus) return true;
  return !isLoneDate(run.text) && !isLoneTime(run.text);
}

/**
 * True when `value` holds a phone number: a run of digits (`\p{Nd}`, any
 * script) joined only by non-letter, non-digit characters, at most
 * {@link MAX_JOINING_SEPARATORS} in a row, with 8 or more digits and no
 * upper bound. A letter, a string edge or a longer stretch of separators
 * ends a run. The only exemption is a run that is exactly one date or one
 * ISO time (`2026-11-01T09:30:00.000Z` is a date run and a time run split
 * by the letters), never one directly after `+`, never a date followed by
 * more digits.
 */
export function containsPhoneNumber(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return normalizedHasPhone(normalizeForDetection(value));
}

function normalizedHasPhone(text: string): boolean {
  let run: DigitRun | null = null;
  let pendingSeparators = '';
  let previous = '';
  for (const char of `${text}a`) {
    if (DIGIT.test(char)) {
      if (run) {
        run.text += pendingSeparators + char;
        run.digits += 1;
      } else {
        run = { text: char, digits: 1, plus: previous === '+' };
      }
      pendingSeparators = '';
    } else if (
      run &&
      !LETTER.test(char) &&
      pendingSeparators.length < MAX_JOINING_SEPARATORS
    ) {
      pendingSeparators += char;
    } else {
      if (run && isPhoneCarrying(run)) return true;
      run = null;
      pendingSeparators = '';
    }
    previous = char;
  }
  return false;
}

/** Both detectors over one pre-passed string. */
export function textCarries(
  value: string,
  kinds: { email: boolean; phone: boolean }
): boolean {
  if (!kinds.email && !kinds.phone) return false;
  const text = normalizeForDetection(value);
  return (
    (kinds.email && normalizedHasEmail(text)) ||
    (kinds.phone && normalizedHasPhone(text))
  );
}
