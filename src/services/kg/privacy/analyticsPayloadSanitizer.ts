// SPDX-License-Identifier: EUPL-1.2
/**
 * analyticsPayloadSanitizer - Last line of defence before analytics leaves the app.
 *
 * The telemetry consent notice (TelemetryService.TELEMETRY_DATA_DESCRIPTION)
 * promises: "No personal contact data, names, emails, or relationship
 * information is ever collected." Renderer call sites cannot be trusted to
 * honour that on their own — they spread arbitrary `...metadata` objects into
 * event properties. This module enforces the promise at the single point every
 * event must pass through (analyticsHandlers).
 *
 * Policy (deny-by-default for free text):
 *   - numbers / booleans / null  -> always allowed (counts, durations, flags)
 *   - strings                    -> allowed ONLY when the key is structural
 *                                   (see SAFE_STRING_PROPERTY_KEYS)
 *   - anything else              -> dropped (objects, arrays, undefined)
 *
 * Adding a key here is a privacy decision: it must be a fixed vocabulary term
 * (a column name, a UI element id, an enum) and never user or contact content.
 *
 * Story 6-10 / 6-11: No Telemetry by Default, No Third-Party Data Transmission.
 */

/**
 * Keys whose string values are structural rather than user content.
 * Compared after normalization (see `normalizeKey`), so `fieldName`,
 * `field_name` and `FIELD_NAME` are all the same key.
 */
export const SAFE_STRING_PROPERTY_KEYS: ReadonlySet<string> = new Set([
  // provenance of the event
  'source',
  'component',
  'trigger',
  'method',
  'eventsource',
  // what the user did
  'action',
  'interactiontype',
  'feature',
  'element',
  'formname',
  'operation',
  'processingtype',
  'searchtype',
  'enhancementsource',
  // structural descriptors (column / filter / sort vocabulary)
  'fieldname',
  'field',
  'filtertype',
  'direction',
  'sortfield',
  'entitytype',
  'category',
  // where in the UI
  'page',
  'screen',
  'view',
  'tab',
  'panel',
  'section',
  // outcome
  'status',
  'result',
  'reason',
  // disclosed error categories (see TELEMETRY_DATA_DESCRIPTION.errors)
  'errorname',
  'errortype',
  'errormessage',
  'errorstack',
  // disclosed app_info categories
  'appversion',
  'electronversion',
  'os',
  'platform',
  'locale',
  'theme',
  'provider',
  'model',
]);

/** Matches a UUID of any version — the usual shape of an entity id. */
const UUID_SEGMENT = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Matches an opaque id: a long hex run, or a numeric run like a row id. */
const OPAQUE_ID_SEGMENT = /^(?:[0-9a-f]{16,}|\d{4,})$/i;

/** True when a route segment identifies a record rather than naming a screen. */
function isIdentifierSegment(segment: string): boolean {
  return UUID_SEGMENT.test(segment) || OPAQUE_ID_SEGMENT.test(segment);
}

/** Normalize a property key so casing and separators don't defeat the allowlist. */
function normalizeKey(key: string): string {
  return key.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
}

/**
 * Strip every property that could carry personal data.
 *
 * @param properties - raw event properties from the renderer
 * @returns a new object containing only allowed properties
 */
export function sanitizeAnalyticsProperties(
  properties?: Record<string, unknown> | null
): Record<string, unknown> {
  if (!properties) {
    return {};
  }

  const safe: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(properties)) {
    if (
      value === null ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      safe[key] = value;
      continue;
    }

    if (
      typeof value === 'string' &&
      SAFE_STRING_PROPERTY_KEYS.has(normalizeKey(key))
    ) {
      safe[key] = value;
    }
    // Everything else (free-text strings, objects, arrays, undefined) is dropped.
  }

  return safe;
}

/**
 * Replace identifier-looking segments of a route with `:id` so page views
 * describe the screen ("/contacts/:id") and not which record was opened,
 * and give every route a leading slash so call sites agree on one name.
 *
 * @param page - route or URL path as reported by the renderer
 * @returns the route with entity identifiers redacted
 */
export function redactPagePath(page: string): string {
  const redacted = page
    .split('/')
    .map((segment) => (isIdentifierSegment(segment) ? ':id' : segment))
    .join('/');
  // One spelling per screen: "contacts" and "/contacts" must aggregate together.
  return redacted.startsWith('/') ? redacted : `/${redacted}`;
}
