// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.6 (FR-L23): the text leg of contact search reads the contact's
 * whole `properties`, which can hold its email addresses and phone numbers.
 * For a caller that may not see one of those kinds (an assistant whose
 * settings omit it), a text hit is kept only if every query token still
 * matches the contact once those values are removed, so a hit can never
 * rest on a hidden email or phone, whatever the query looks like (a local
 * part, a domain, a number split into groups, a number after padding).
 *
 * Pure: no database. Tokens and text are folded like the email matcher
 * (`foldSearchText`: accents and case), so `zoe` still keeps `Zoé`.
 */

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

/** True when every kind may be matched: nothing to blind. */
export function seesAllContactDetails(
  visibility: ContactDetailVisibility
): boolean {
  return visibility.match_phones && visibility.match_emails;
}

/** `properties` without the keys of the hidden kinds (top level). */
function blindProperties(
  properties: unknown,
  visibility: ContactDetailVisibility
): Record<string, unknown> {
  if (typeof properties !== 'object' || properties === null) return {};
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (!visibility.match_emails && EMAIL_KEY.test(key)) continue;
    if (!visibility.match_phones && PHONE_KEY.test(key)) continue;
    // eslint-disable-next-line security/detect-object-injection -- own key of an entry
    kept[key] = value;
  }
  return kept;
}

/**
 * True when every whitespace token of `query` (folded) is a substring of
 * the contact's folded name or of its properties with the hidden kinds
 * removed. A query with no token keeps nothing.
 */
export function matchesWithoutHiddenDetails(
  entity: { name?: string | null; properties?: unknown },
  query: string,
  visibility: ContactDetailVisibility
): boolean {
  const tokens = foldSearchText(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  const haystack = foldSearchText(
    `${entity.name ?? ''}\n${JSON.stringify(
      blindProperties(entity.properties, visibility)
    )}`
  );
  return tokens.every((token) => haystack.includes(token));
}
