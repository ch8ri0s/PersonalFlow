// SPDX-License-Identifier: EUPL-1.2
/**
 * Phone number normalization and formatting utilities.
 *
 * Single source of truth for:
 *   - Canonicalizing user-entered numbers to E.164 storage format.
 *   - Detecting country (ISO-3166) from a number or falling back to the
 *     system locale when the number is ambiguous (no leading +).
 *   - Formatting stored numbers back into national/international display
 *     strings for the UI.
 *
 * Used by:
 *   - ContactRelationService.createPhoneEntity (write path)
 *   - Apple Contacts sync, LinkedIn extension, CSV bulk import
 *   - The one-shot migration that backfills existing Phone entities
 *   - The renderer's contact modal (via re-export boundary)
 *
 * NOTE: libphonenumber-js is already a dependency of this project
 * (see src/utils/validationUtils.ts) — no new dep added.
 */

import {
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js';
import { logger } from '../../../utils/logger';

export interface NormalizedPhone {
  /** E.164 canonical form, e.g. "+41774353934". Stored in Phone.number. */
  e164: string;
  /** ISO-3166 alpha-2 country code, e.g. "CH". Stored in Phone.country. */
  country: CountryCode;
  /** National format for display, e.g. "077 435 39 34". */
  national: string;
  /** International format for display, e.g. "+41 77 435 39 34". */
  international: string;
}

let cachedSystemCountry: CountryCode | null = null;

/**
 * Allow the Electron main process to inject its detected locale country
 * (via app.getLocaleCountryCode()) at startup. The util cannot call
 * Electron itself — a static `import 'electron'` would crash in the
 * renderer / Node tests / migrations, and a dynamic `require()` is
 * flagged by Sonar as a security hotspot. Callers who know they're in
 * Electron should call this once at app boot.
 */
export function setSystemDefaultCountry(country: CountryCode | null): void {
  cachedSystemCountry = country;
}

/**
 * Resolve the user's default country. Returns the value previously set
 * via setSystemDefaultCountry(), otherwise falls back to the browser /
 * Node locale, otherwise US. Cached per process because the system
 * locale cannot change without a restart.
 */
export function getSystemDefaultCountry(): CountryCode {
  if (cachedSystemCountry) return cachedSystemCountry;

  // Renderer / test fallback: browser locale.
  try {
    const nav =
      typeof globalThis !== 'undefined'
        ? (globalThis as { navigator?: { language?: string } }).navigator
        : undefined;
    const locale =
      nav?.language ||
      (typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().locale
        : '') ||
      '';
    const match = /-([A-Z]{2})\b/.exec(locale);
    if (match) {
      cachedSystemCountry = match[1] as CountryCode;
      return cachedSystemCountry;
    }
  } catch {
    // Ignore.
  }

  cachedSystemCountry = 'US';
  return cachedSystemCountry;
}

/** Reset the cached system country (for tests). */
export function _resetSystemDefaultCountryForTest(): void {
  cachedSystemCountry = null;
}

/**
 * Normalize a user-entered phone number string to canonical form.
 *
 * Accepts anything libphonenumber can parse:
 *   "+41 77 435 39 34"    -> e164 "+41774353934", country "CH"
 *   "077 435 39 34" (CH)  -> e164 "+41774353934", country "CH"
 *   "(555) 123-4567" (US) -> e164 "+15551234567", country "US"
 *   "+33 6 12 34 56 78"   -> e164 "+33612345678", country "FR"
 *
 * Returns null if the number cannot be parsed into a valid phone for
 * any supported country. Callers should fall back to storing the raw
 * string in that case.
 *
 * @param raw - whatever the user typed
 * @param defaultCountry - region to assume when `raw` has no + prefix;
 *                        defaults to the system locale country
 */
export function normalizePhoneToE164(
  raw: string | null | undefined,
  defaultCountry?: CountryCode
): NormalizedPhone | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const country = defaultCountry ?? getSystemDefaultCountry();

  let parsed: PhoneNumber | undefined;
  try {
    parsed = parsePhoneNumberFromString(trimmed, country);
  } catch (err) {
    logger.debug('phoneNumberUtils: parse threw', {
      raw: trimmed,
      country,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  if (!parsed || !parsed.isValid()) return null;

  return {
    e164: parsed.number,
    country: parsed.country ?? country,
    national: parsed.formatNational(),
    international: parsed.formatInternational(),
  };
}

/**
 * Format a stored E.164 number for display.
 *
 * `style`:
 *   "national"      -> "077 435 39 34"
 *   "international" -> "+41 77 435 39 34"  (default)
 *   "uri"           -> "tel:+41774353934"  (for href)
 *
 * Returns the input unchanged if it cannot be parsed (defensive -
 * should only happen on legacy pre-migration rows).
 */
export function formatPhoneForDisplay(
  e164: string | null | undefined,
  style: 'national' | 'international' | 'uri' = 'international'
): string {
  if (!e164) return '';
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  switch (style) {
    case 'national':
      return parsed.formatNational();
    case 'uri':
      return parsed.getURI();
    case 'international':
    default:
      return parsed.formatInternational();
  }
}

/**
 * Best-effort country detection for a raw input, used by the form's
 * live input-helper to show the flag/country name as the user types.
 *
 * Returns null if nothing parses yet (still typing).
 */
export function detectCountryFromInput(
  raw: string,
  defaultCountry?: CountryCode
): CountryCode | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const country = defaultCountry ?? getSystemDefaultCountry();
  try {
    const parsed = parsePhoneNumberFromString(trimmed, country);
    if (parsed?.country) return parsed.country;
    if (trimmed.startsWith('+')) return null;
    return country;
  } catch {
    return null;
  }
}
