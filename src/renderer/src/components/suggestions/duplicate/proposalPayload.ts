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

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(str).filter((item): item is string => item !== null);
}

/** Story 77.4: the phones an `add-contact` proposal carries. */
export function proposedPhones(payload: Record<string, unknown>): string[] {
  return strings(payload.phones);
}

/** Story 77.4: the proposal's job title, or null. */
export function proposedJobTitle(
  payload: Record<string, unknown>
): string | null {
  return str(pick(payload, 'jobTitle', 'job_title'));
}

/** How long a note excerpt on a card may run, in characters. */
export const NOTE_EXCERPT_LENGTH = 120;

/**
 * Story 77.4: the start of the proposal's note (else its how-we-met text),
 * whitespace collapsed and cut at {@link NOTE_EXCERPT_LENGTH}, or null.
 * Shown as plain text: it came from an assistant.
 */
export function proposedNoteExcerpt(
  payload: Record<string, unknown>
): string | null {
  const note =
    str(payload.note) ?? str(pick(payload, 'howWeMet', 'how_we_met'));
  if (!note) return null;
  // Code points, not UTF-16 units: a surrogate pair is never split.
  const chars = Array.from(note.replaceAll(/\s+/g, ' '));
  return chars.length > NOTE_EXCERPT_LENGTH
    ? `${chars.slice(0, NOTE_EXCERPT_LENGTH).join('').trimEnd()}…`
    : chars.join('');
}

/** Story 77.4: every address an `add-contact` proposal carries. */
export function proposedEmails(payload: Record<string, unknown>): string[] {
  return strings(payload.emails);
}

/** Story 77.4: the proposal's tags. */
export function proposedTags(payload: Record<string, unknown>): string[] {
  return strings(payload.tags);
}

/** Story 77.4: the proposal's LinkedIn URL, or null. */
export function proposedLinkedinUrl(
  payload: Record<string, unknown>
): string | null {
  return str(pick(payload, 'linkedinUrl', 'linkedin_url'));
}
