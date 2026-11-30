// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — reads a contact proposal's payload, whatever case transform
 * the IPC bridge applied (the typed client delivers camelCase; tests and
 * older rows may carry snake_case).
 */

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function pick(
  payload: Record<string, unknown>,
  camel: string,
  snake: string
): unknown {
  return payload[camel] ?? payload[snake];
}

/** Id of the existing contact the proposal may duplicate, or null. */
export function possibleDuplicateOf(
  payload: Record<string, unknown>
): string | null {
  return str(pick(payload, 'possibleDuplicateOf', 'possible_duplicate_of'));
}

/** The proposal's (hinted or inferred) company name, or null. */
export function proposedCompanyName(
  payload: Record<string, unknown>
): string | null {
  const company = payload.company;
  if (typeof company === 'string') return str(company);
  if (typeof company !== 'object' || company === null) return null;
  return str(
    pick(company as Record<string, unknown>, 'companyName', 'company_name')
  );
}

/** "First Last" from the proposal's parsed name parts, or null. */
export function proposedName(payload: Record<string, unknown>): string | null {
  const first = str(pick(payload, 'firstName', 'first_name'));
  const last = str(pick(payload, 'lastName', 'last_name'));
  return [first, last].filter(Boolean).join(' ') || null;
}

/** The proposal's email address, or null. */
export function proposedEmail(payload: Record<string, unknown>): string | null {
  return str(payload.email);
}
