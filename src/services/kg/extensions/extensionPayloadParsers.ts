// SPDX-License-Identifier: EUPL-1.2
/**
 * Payload parsers for macOS extension intents — Epic 64.
 *
 * Pure functions, no service or database access: an extension hands over a URL
 * (plus whatever page metadata it scraped) or a vCard, and these turn it into
 * a flat property bag for `createEntity({ type, data, source })`.
 * `EntityCreateService` stores `data` as `entities.properties` and derives
 * `entities.name` from it — a nested `{ name, properties }` envelope would
 * persist as `properties.properties.*` and name the contact "Unnamed Contact".
 * Nothing here fetches anything — enrichment is the app's job, not the intent
 * path's, which must answer inside the broker's 5-second window.
 *
 * snake_case throughout: these properties land straight in the Knowledge Graph.
 */

/** What an extension payload boils down to before it becomes an entity. */
export interface ParsedContactPayload {
  name: string;
  properties: Record<string, unknown>;
}

export interface UrlContactMetadata {
  title?: string;
  description?: string;
  image_url?: string;
}

/**
 * Turns a shared URL into a contact draft.
 *
 * Returns `null` for anything that is not an http(s) URL — a `javascript:` or
 * `file:` payload from a hostile share must never reach entity creation.
 */
export function parseUrlContact(
  url: string,
  metadata?: UrlContactMetadata
): ParsedContactPayload | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return null;
  }

  const isLinkedIn = parsedUrl.hostname.endsWith('linkedin.com');
  const slug = parsedUrl.pathname.split('/').filter(Boolean).pop() ?? '';
  const name =
    metadata?.title?.trim() ||
    slug.replaceAll(/[-_]+/g, ' ').trim() ||
    parsedUrl.hostname;

  const properties: Record<string, unknown> = {
    source_url: trimmed,
    captured_at: new Date().toISOString(),
  };
  // The LinkedIn URL gets its canonical property name so the existing
  // LinkedIn matching/dedup paths recognise it; anything else is a generic
  // profile url.
  if (isLinkedIn) properties.linkedin_url = trimmed;
  else properties.profile_url = trimmed;
  if (metadata?.description) properties.headline = metadata.description;
  if (metadata?.image_url) properties.avatar_url = metadata.image_url;

  return { name, properties };
}

/** Names accumulated while walking a vCard. */
interface VCardNames {
  full: string;
  first: string;
  last: string;
}

/**
 * Applies one `KEY:value` line to the accumulating draft.
 *
 * Keys may carry parameters (`EMAIL;type=WORK:…`), so each is matched on its
 * base name.
 */
function applyVCardLine(
  key: string,
  value: string,
  properties: Record<string, unknown>,
  names: VCardNames
): void {
  const base = key.split(';')[0];

  switch (base) {
    case 'FN':
      names.full = value;
      return;
    case 'N': {
      const [family = '', given = ''] = value.split(';');
      names.last = family.trim();
      names.first = given.trim();
      return;
    }
    case 'ORG':
      properties.company = value.split(';')[0].trim();
      return;
    case 'TITLE':
      properties.headline = value;
      return;
    case 'EMAIL':
      properties.email = value;
      return;
    case 'TEL':
      properties.phone = value;
      return;
    default:
      // Everything else (PHOTO, ADR, NOTE, …) belongs to the CSV / connector
      // import paths, which already own full vCard handling.
      return;
  }
}

/**
 * Minimal vCard 3.0/4.0 reader: the fields a Share Sheet payload actually
 * carries (FN/N, ORG, TITLE, EMAIL, TEL).
 *
 * Returns `null` when the payload is not a vCard or carries no usable name —
 * a nameless contact is worse than no contact.
 */
export function parseVCard(vcard: string): ParsedContactPayload | null {
  if (!vcard.includes('BEGIN:VCARD')) return null;

  const properties: Record<string, unknown> = {
    captured_at: new Date().toISOString(),
  };
  const names: VCardNames = { full: '', first: '', last: '' };

  for (const rawLine of vcard.split(/\r?\n/)) {
    const line = rawLine.trim();
    const separator = line.indexOf(':');
    if (separator === -1) continue;

    const key = line.slice(0, separator).toUpperCase();
    const value = line.slice(separator + 1).trim();
    if (value) applyVCardLine(key, value, properties, names);
  }

  const name = names.full || [names.first, names.last].filter(Boolean).join(' ');
  if (!name) return null;

  if (names.first) properties.first_name = names.first;
  if (names.last) properties.last_name = names.last;
  return { name, properties };
}

/**
 * Flatten a parsed contact into the `data` bag `EntityCreateService` persists.
 *
 * `full_name` is what `extractEntityName` reads first for Contact. URL shares
 * have no structured N/FN fields, so we also infer `first_name` / `last_name`
 * from the display name; vCard structured names in `parsed.properties` win.
 */
export function toContactCreateData(
  parsed: ParsedContactPayload
): Record<string, unknown> {
  const parts = parsed.name.trim().split(/\s+/).filter(Boolean);
  const inferred: Record<string, unknown> = {};
  if (parts[0]) inferred.first_name = parts[0];
  if (parts.length > 1) inferred.last_name = parts.slice(1).join(' ');

  return {
    ...inferred,
    ...parsed.properties,
    full_name: parsed.name,
  };
}

export interface NoteCreateFields {
  text: string;
  source_app?: string | null;
  selection_context?: string | null;
}

/**
 * Flatten shared text into the `data` bag a Note entity expects.
 * `transformToNote` reads `properties.content` / `properties.title`.
 */
export function toNoteCreateData(
  fields: NoteCreateFields
): Record<string, unknown> {
  const title = fields.text.slice(0, 80);
  return {
    name: title,
    title,
    content: fields.text,
    source_app: fields.source_app ?? null,
    selection_context: fields.selection_context ?? null,
    captured_at: new Date().toISOString(),
  };
}
