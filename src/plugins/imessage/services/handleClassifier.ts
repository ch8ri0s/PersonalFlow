// SPDX-License-Identifier: EUPL-1.2
/**
 * Helpers for classifying and labelling iMessage handles.
 *
 * A "handle" from chat.db is either a phone number (e.g. "+14155551234") or an
 * Apple ID email (e.g. "jane@icloud.com"). These helpers normalise the raw
 * value and derive a provisional display name for the discovered-contact
 * suggestion. Names are best-effort placeholders — the user reviews and renames
 * each suggestion before it becomes a real Contact.
 */
import { normalizePhoneToE164 } from '../../../services/kg/contacts/phoneNumberUtils';
import type { IMessageIdentifierKind } from '../types/IMessage.types';

export interface ClassifiedHandle {
  kind: IMessageIdentifierKind;
  /** Canonical identifier: E.164 phone or lowercased email. Falls back to the
   *  trimmed raw value when a phone can't be parsed. */
  normalized: string;
  /** True when the raw value parsed into a structurally valid phone/email. */
  valid: boolean;
}

/** Placeholder surname used when no real name can be derived from a handle. */
export const PLACEHOLDER_LAST_NAME = '(iMessage)';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Classify a raw handle as phone or email and normalise it. */
export function classifyHandle(raw: string): ClassifiedHandle {
  const trimmed = raw.trim();
  if (trimmed.includes('@')) {
    const lower = trimmed.toLowerCase();
    return { kind: 'email', normalized: lower, valid: EMAIL_RE.test(lower) };
  }
  const parsed = normalizePhoneToE164(trimmed);
  if (parsed) {
    return { kind: 'phone', normalized: parsed.e164, valid: true };
  }
  // Unparseable phone — keep the raw digits so it can still be surfaced/deduped.
  return { kind: 'phone', normalized: trimmed, valid: false };
}

function capitalize(token: string): string {
  if (!token) return token;
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

/**
 * Derive a provisional { first_name, last_name } for a classified handle.
 * Email local parts like "jane.doe" become "Jane" / "Doe"; everything else
 * uses the identifier as the first name and a clear placeholder surname.
 */
export function deriveName(handle: ClassifiedHandle): {
  first_name: string;
  last_name: string;
} {
  if (handle.kind === 'email') {
    const localPart = handle.normalized.split('@')[0] ?? handle.normalized;
    const tokens = localPart.split(/[._-]+/).filter(Boolean);
    if (tokens.length >= 2) {
      return {
        first_name: capitalize(tokens[0]),
        last_name: tokens.slice(1).map(capitalize).join(' '),
      };
    }
    return {
      first_name: capitalize(tokens[0] ?? handle.normalized),
      last_name: PLACEHOLDER_LAST_NAME,
    };
  }
  // Phone: use the number itself as the first name with a placeholder surname.
  return { first_name: handle.normalized, last_name: PLACEHOLDER_LAST_NAME };
}
