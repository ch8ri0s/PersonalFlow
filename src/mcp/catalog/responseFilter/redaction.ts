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
import { textCarries } from './textDetectors';

export { containsEmailAddress, containsPhoneNumber } from './textDetectors';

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
    const kinds = {
      email: redacted.has('email'),
      phone: redacted.has('phone'),
    };
    return textCarries(value, kinds) ? null : value;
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
