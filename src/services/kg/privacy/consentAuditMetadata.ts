// SPDX-License-Identifier: EUPL-1.2
/**
 * What a stored `consent_change` AuditLog row says (DW-183).
 *
 * The strict decoder `getConsentHistory` reads an audit row's `metadata_json`
 * through. Every `ConsentService` writer stores `{ action, scopes: string[] }`
 * as a JSON string. The one exception is the Assistant Host grant change
 * (Story 71.4): `AgentHostGrantService` stores `{ action: 'update', host_id,
 * ...changed fields }` with no scopes. Anything else is corruption, and the
 * history must flag it rather than guess — a guessed `grant` would rewrite the user's consent
 * trail. `ensureAuditEntry` reads the same field more leniently, on purpose
 * (see the comment at its matcher).
 *
 * Pure — no I/O, no imports, no logging. Reading the rows, and logging the
 * ones that do not decode, belongs to `ConsentService`.
 */

/** Every action a `consent_change` audit entry can record. */
const CONSENT_AUDIT_ACTIONS = [
  'grant',
  'revoke',
  'grandfather',
  'decline',
  // Story 71.4: an Assistant Host grant's configuration changed (tool modes,
  // merge line, redacted fields, Summaries Only). Written by
  // `AgentHostGrantService.updateGrant`.
  'update',
] as const;

/**
 * Actions recorded on a `consent_change` audit entry. Single source of truth —
 * `ConsentAuditEntry.action`, `getConsentHistory` and `createAuditEntry` all
 * use this type (Story 62.1 AC4).
 */
export type ConsentAuditAction = (typeof CONSENT_AUDIT_ACTIONS)[number];

/** The decoded content of a readable `consent_change` audit row. */
export interface ConsentAuditMetadata {
  action: ConsentAuditAction;
  scopes: string[];
}

function isConsentAuditAction(value: unknown): value is ConsentAuditAction {
  return (
    typeof value === 'string' &&
    (CONSENT_AUDIT_ACTIONS as readonly string[]).includes(value)
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

/**
 * Decode an audit row's raw `metadata_json`.
 *
 * Returns `null` — unreadable — when the value is not a string (absent,
 * `null`), is not valid JSON (including `''`), is JSON but not a plain
 * object (`null`, `"grant"`, `[]`), names no known action, or carries
 * `scopes` that are missing, not an array, or hold a non-string. Scopes are
 * rejected whole, never filtered: a partly-valid list would misreport what
 * the user agreed to.
 *
 * An `update` row (Story 71.4) carries no scopes: it decodes with
 * `scopes: []` when it names its `host_id` (a non-empty string); scopes, if
 * present, must still be a string array. The changed grant fields it lists
 * are not decoded here (the grant service owns that vocabulary).
 */
export function decodeConsentAuditMetadata(
  raw: unknown
): ConsentAuditMetadata | null {
  if (typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const { action, scopes } = record;
  if (!isConsentAuditAction(action)) return null;
  if (action === 'update') return decodeGrantUpdate(record);
  if (!isStringArray(scopes)) return null;
  return { action, scopes };
}

function decodeGrantUpdate(
  record: Record<string, unknown>
): ConsentAuditMetadata | null {
  const { host_id: hostId, scopes } = record;
  if (typeof hostId !== 'string' || hostId.length === 0) return null;
  if (scopes !== undefined && !isStringArray(scopes)) return null;
  return { action: 'update', scopes: scopes ?? [] };
}
