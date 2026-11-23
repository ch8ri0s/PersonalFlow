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
  return value.split(/\s+/).some((raw) => {
    const token = trimTrailingPunctuation(raw);
    const at = token.indexOf('@');
    if (at <= 0) return false;
    const dot = token.indexOf('.', at + 2);
    return dot !== -1 && dot < token.length - 1;
  });
}
