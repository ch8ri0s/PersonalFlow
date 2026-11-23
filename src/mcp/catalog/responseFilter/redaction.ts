// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: what each redaction kind removes from a success payload. The
 * response filter is the only place field redaction happens (pinned by
 * `tests/unit/architecture/agent-response-filter.test.ts`).
 *
 * - `email`: record keys `emails` / `email`, the `name` of an `Email`
 *   record, and `propose-contact`'s top-level `email` (declared with
 *   `redact: 'email'` in `toolProjections.ts`);
 * - `phone`: `phones` / `phone`, and the `name` of a `Phone` record;
 * - `notes`: `get-contact.notes`, and the `name` of a `Note` record;
 * - `observations`: any `observations` key, anywhere.
 *
 * The record and its `id` / `type` stay, so counts, totals and pages are
 * unchanged.
 */
import type { RedactionField } from '../../../shared/agentSurface/agentHostGrant';

/** Record keys each kind removes (beyond the keys declared `redact`). */
export const REDACTED_RECORD_KEYS: Readonly<
  Record<RedactionField, readonly string[]>
> = {
  email: ['emails', 'email'],
  phone: ['phones', 'phone'],
  notes: ['notes'],
  observations: ['observations'],
};

/** The entity types whose `name` IS the redacted value. */
const NAME_KIND_BY_TYPE: Readonly<Record<string, RedactionField>> = {
  Email: 'email',
  Phone: 'phone',
  Note: 'notes',
};

/** True when `key` of a record of `type` is removed under `redacted`. */
export function isRedactedRecordKey(
  key: string,
  type: string | null,
  redacted: ReadonlySet<RedactionField>
): boolean {
  for (const kind of redacted) {
    // eslint-disable-next-line security/detect-object-injection -- kind is a closed-vocabulary value
    if (REDACTED_RECORD_KEYS[kind].includes(key)) return true;
  }
  if (
    key !== 'name' ||
    type === null ||
    !Object.hasOwn(NAME_KIND_BY_TYPE, type)
  ) {
    return false;
  }
  // eslint-disable-next-line security/detect-object-injection -- own key checked above
  return redacted.has(NAME_KIND_BY_TYPE[type]);
}

/** `token` without trailing sentence punctuation (a manual loop: no regex). */
function trimTrailingPunctuation(token: string): string {
  let end = token.length;
  while (end > 0 && '.,;:!?)]>"\''.includes(token[end - 1])) end -= 1;
  return token.slice(0, end);
}

/**
 * True when `value` is a string holding an email-shaped token
 * (`local@domain.tld`). Linear: one pass over whitespace-separated tokens,
 * no backtracking regex.
 */
export function containsEmailAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  // NFKC first: a full-width `＠` or `．` reads as `@` / `.` (security review).
  return value
    .normalize('NFKC')
    .split(/\s+/)
    .some((raw) => {
      const token = trimTrailingPunctuation(raw);
      const at = token.indexOf('@');
      if (at <= 0) return false;
      const dot = token.indexOf('.', at + 2);
      return dot !== -1 && dot < token.length - 1;
    });
}

/** Any decimal digit, in any script (`0`-`9`, `٠`-`٩`, …). One code unit. */
const DIGIT = /^\p{Nd}$/u;
/** Any whitespace, any dash, `.`, `/` and brackets (one code unit). */
const SEPARATOR = /^[\s\p{Pd}./()]$/u;

function isDigit(char: string): boolean {
  return DIGIT.test(char);
}

function isSeparator(char: string): boolean {
  return SEPARATOR.test(char);
}

/** A run of digit groups joined by phone separators, as scanned. */
interface DigitRun {
  plus: boolean;
  groups: number[];
  /** The separators between consecutive groups (`seps[i]` sits before group i+1). */
  seps: string[];
}

/**
 * True when the first three groups read as a date (`2026-11-23`,
 * `23.11.2026`, `23/11/2026`).
 */
function startsWithDate(run: DigitRun): boolean {
  const [a, b, c] = run.groups;
  if (c === undefined) return false;
  const joined = run.seps
    .slice(0, 2)
    .every((sep) => sep === '-' || sep === '.' || sep === '/');
  return joined && b === 2 && ((a === 4 && c === 2) || (a === 2 && c === 4));
}

/**
 * Phone-carrying (D8): at least 9 digits, or 8 after a leading `+`, once a
 * leading date is set aside. A run above 15 digits counts too (fail closed:
 * a number written next to other digit groups is not let through).
 */
function isPhoneRun(run: DigitRun): boolean {
  const groups = startsWithDate(run) ? run.groups.slice(3) : run.groups;
  const plus = run.plus && groups === run.groups;
  const digits = groups.reduce((sum, length) => sum + length, 0);
  return digits >= (plus ? 8 : 9);
}

/**
 * Scan one run starting at `start` (a digit, or `+` / `(` before a digit).
 * Returns the run and the index after it. At most two separator characters
 * in a row (`) `, ` (`) continue a run.
 */
function scanRun(text: string, start: number): { run: DigitRun; end: number } {
  const run: DigitRun = {
    plus: text.charAt(start) === '+',
    groups: [],
    seps: [],
  };
  let i = run.plus ? start + 1 : start;
  let group = 0;
  let pending = '';
  while (i < text.length) {
    const char = text.charAt(i);
    if (isDigit(char)) {
      if (group === 0 && run.groups.length > 0)
        run.seps.push(pending.trim() || ' ');
      group += 1;
      pending = '';
    } else if (isSeparator(char) && pending.length < 2) {
      if (group > 0) run.groups.push(group);
      group = 0;
      pending += char;
    } else {
      break;
    }
    i += 1;
  }
  if (group > 0) run.groups.push(group);
  return { run, end: i };
}

/**
 * True when `value` is a string holding a phone-shaped number (D8).
 * Conservative and linear: NFKC, then one left-to-right pass; the only
 * regexes test a single character.
 *
 * - Matches: a run of digits (any script, full-width included) joined by at
 *   most two separators in a row (any whitespace, any dash, `.`, `/`,
 *   brackets) holding 9 or more digits, or 8 or more after a leading `+`
 *   (`+41 79 123 45 67`, `(555) 123-4567`, `0791234567`, `079/123/45/67`).
 * - Misses: numbers with fewer digits (`123-4567`), spelled-out numbers,
 *   numbers split by other characters or across lines.
 * - Over-matches: any other long digit run (an account or card number, an
 *   epoch timestamp, a compact `20261123093000`, years separated by single
 *   spaces); a leading date (`2026-11-23`, `23.11.2026`, `23/11/2026`) is
 *   set aside, and a time after it (`09:30`) breaks the run.
 */
export function containsPhoneNumber(input: unknown): boolean {
  if (typeof input !== 'string') return false;
  const value = input.normalize('NFKC');
  let i = 0;
  while (i < value.length) {
    const char = value.charAt(i);
    const startsRun =
      isDigit(char) ||
      ((char === '+' || char === '(') && isDigit(value.charAt(i + 1)));
    if (!startsRun) {
      i += 1;
      continue;
    }
    const { run, end } = scanRun(value, i);
    if (isPhoneRun(run)) return true;
    i = Math.max(end, i + 1);
  }
  return false;
}

/**
 * D8: `value` (a free-text value, at any depth) with every string that
 * carries a redacted kind (an email address under `email`, a phone number
 * under `phone`) replaced by null. Other values are returned as they are.
 */
export function dropTextCarryingRedactedKind(
  value: unknown,
  redacted: ReadonlySet<RedactionField>,
  depth = 0
): unknown {
  if (typeof value === 'string') {
    if (redacted.has('email') && containsEmailAddress(value)) return null;
    if (redacted.has('phone') && containsPhoneNumber(value)) return null;
    return value;
  }
  if (depth > 32 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) =>
      dropTextCarryingRedactedKind(item, redacted, depth + 1)
    );
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    // eslint-disable-next-line security/detect-object-injection -- copying own entries
    out[key] = dropTextCarryingRedactedKind(child, redacted, depth + 1);
  }
  return out;
}
