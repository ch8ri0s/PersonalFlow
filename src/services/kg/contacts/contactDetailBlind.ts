// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.6 (FR-L23): the text leg of contact search reads the contact's
 * whole `properties`, which can hold its email addresses and phone numbers.
 * For a caller that may not see one of those kinds (an assistant whose
 * settings omit it), a text hit is kept only if every query token still
 * matches the contact once every value of those kinds is removed, so a hit
 * can never rest on a hidden email or phone.
 *
 * Fail closed, in layers:
 * - blinding by key, at every depth (`email`, `work_emails`, `phone`,
 *   `mobile`, `fax`, …);
 * - blinding by content, at every depth, the name included: every string
 *   (or number) that the response filter's D8 detector (`textCarries`)
 *   flags for a hidden kind is dropped, so search and redaction never
 *   disagree on what carries an email or a phone;
 * - matching on values only (never keys or JSON syntax), word by word as
 *   the FTS5 `unicode61` tokenizer does: each query token is a phrase of
 *   words whose last word is a prefix, after accent and case folding.
 *
 * Pure: no database.
 */

import { textCarries } from '../../../shared/agentSurface/textDetectors';
import { foldSearchText } from './emailQuery';

/** Which contact-detail kinds the caller may match on. */
export interface ContactDetailVisibility {
  match_phones: boolean;
  match_emails: boolean;
}

/** A property key that holds email addresses (`email`, `work_emails`, …). */
const EMAIL_KEY = /e-?mail/i;
/** A property key that holds phone numbers (`phone`, `mobile`, `fax`, …). */
const PHONE_KEY = /phone|mobile|(^|_)(tel|fax|sms|whatsapp)(_|$)/i;
/** A run of letters or digits: one FTS5 `unicode61` token. */
const WORD = /[\p{L}\p{N}]+/gu;
/** Nesting below this depth is not read (and so never matched). */
const MAX_DEPTH = 8;

/** True when every kind may be matched: nothing to blind. */
export function seesAllContactDetails(
  visibility: ContactDetailVisibility
): boolean {
  return visibility.match_phones && visibility.match_emails;
}

/** The folded words of `text`, as FTS5 `unicode61` splits them. */
function words(text: string): string[] {
  return foldSearchText(text).match(WORD) ?? [];
}

function hiddenKey(key: string, visibility: ContactDetailVisibility): boolean {
  return (
    (!visibility.match_emails && EMAIL_KEY.test(key)) ||
    (!visibility.match_phones && PHONE_KEY.test(key))
  );
}

/**
 * Every string and number value of `value` that carries no hidden kind,
 * skipping the hidden kinds' keys at every depth.
 */
function visibleValues(
  value: unknown,
  visibility: ContactDetailVisibility,
  depth = 0
): string[] {
  if (depth > MAX_DEPTH || value === null || value === undefined) return [];
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value);
    const carries = textCarries(text, {
      email: !visibility.match_emails,
      phone: !visibility.match_phones,
    });
    return carries ? [] : [text];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => visibleValues(item, visibility, depth + 1));
  }
  if (typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) =>
      hiddenKey(key, visibility)
        ? []
        : visibleValues(item, visibility, depth + 1)
    );
  }
  return [];
}

/** True when `phrase` (≥1 word) occurs in `haystack`, its last word a prefix. */
function hasPhrase(haystack: readonly string[], phrase: readonly string[]) {
  const last = phrase.length - 1;
  for (let start = 0; start + last < haystack.length; start++) {
    const fits = phrase.every((word, i) =>
      i === last
        ? haystack[start + i].startsWith(word)
        : haystack[start + i] === word
    );
    if (fits) return true;
  }
  return false;
}

/**
 * True when every whitespace token of `query` matches, as an FTS5 prefix
 * phrase, within one value of the contact's name or properties once every
 * value of a hidden kind is removed. A query with no word keeps nothing.
 */
export function matchesWithoutHiddenDetails(
  entity: { name?: string | null; properties?: unknown },
  query: string,
  visibility: ContactDetailVisibility
): boolean {
  const phrases = query
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => words(token));
  if (phrases.length === 0 || phrases.some((p) => p.length === 0)) {
    return false;
  }
  const values = [
    ...visibleValues(entity.name, visibility),
    ...visibleValues(entity.properties, visibility),
  ].map((value) => words(value));
  return phrases.every((phrase) =>
    values.some((haystack) => hasPhrase(haystack, phrase))
  );
}
