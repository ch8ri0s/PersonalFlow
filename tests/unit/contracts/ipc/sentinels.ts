// SPDX-License-Identifier: EUPL-1.2
/**
 * Traceable argument values for IPC contract cases. Each value is unique, so
 * finding it in the captured payload proves the preload forwarded that very
 * argument; each is also valid for the common Zod refinements (uuid, email,
 * url, ISO date), so it passes a correct schema.
 */
let counter = 0;
const next = () => (counter += 1);

/** A unique v4-shaped UUID. */
export function id(): string {
  const n = next().toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${n}`;
}

/** A unique free-text value. */
export function text(label = 'value'): string {
  return `sentinel-${label}-${next()}`;
}

/** A unique email address. */
export function email(): string {
  return `sentinel${next()}@example.com`;
}

/** A unique https URL. */
export function url(): string {
  return `https://example.com/sentinel-${next()}`;
}

/** A unique ISO-8601 timestamp. */
export function isoDate(): string {
  const day = (next() % 28) + 1;
  return `2026-01-${String(day).padStart(2, '0')}T10:00:00.000Z`;
}
