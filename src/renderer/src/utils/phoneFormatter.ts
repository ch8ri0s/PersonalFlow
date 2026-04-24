// SPDX-License-Identifier: EUPL-1.2
/**
 * Renderer-side phone formatting helpers.
 *
 * Canonical storage format is E.164 (main process normalizes on write
 * via src/services/kg/contacts/phoneNumberUtils.ts). This module is
 * the read-side mirror: stored E.164 to national/international display,
 * plus the small helpers the contact modal needs while the user types.
 */

import {
  parsePhoneNumberFromString,
  AsYouType,
  type CountryCode,
} from 'libphonenumber-js';

export type PhoneDisplayStyle = 'national' | 'international' | 'uri';

/**
 * Format a stored phone string for display. Returns the raw input
 * unchanged if parsing fails, so legacy pre-migration rows still
 * render instead of disappearing.
 */
export function formatPhoneForDisplay(
  phone: string | null | undefined,
  style: PhoneDisplayStyle = 'international'
): string {
  if (!phone) return '';
  const parsed = parsePhoneNumberFromString(phone);
  if (!parsed) return phone;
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

/** Browser locale ISO-3166 alpha-2 fallback country. */
export function getRendererDefaultCountry(): CountryCode {
  try {
    const nav = globalThis.navigator;
    const locale =
      nav?.language || Intl.DateTimeFormat().resolvedOptions().locale || '';
    const match = /-([A-Z]{2})\b/.exec(locale);
    if (match) return match[1] as CountryCode;
  } catch {
    // Ignore.
  }
  return 'US';
}

/**
 * Format a partial phone number as the user types, applying national
 * formatting for the default country or the country detected from a +
 * prefix.
 */
export function formatAsYouType(
  input: string,
  defaultCountry?: CountryCode
): string {
  if (!input) return '';
  const country = defaultCountry ?? getRendererDefaultCountry();
  const formatter = new AsYouType(country);
  return formatter.input(input);
}

/**
 * Live country detection for the input helper. Returns the two-letter
 * code or null while the input is too incomplete to pin a country.
 */
export function detectCountry(
  input: string,
  defaultCountry?: CountryCode
): CountryCode | null {
  if (!input) return null;
  const country = defaultCountry ?? getRendererDefaultCountry();
  try {
    const parsed = parsePhoneNumberFromString(input, country);
    if (parsed?.country) return parsed.country;
    if (!input.trim().startsWith('+')) return country;
    return null;
  } catch {
    return null;
  }
}

/** ISO-3166 alpha-2 to flag emoji. Pure Unicode, no library. */
export function countryFlag(country: string | null | undefined): string {
  if (!country || country.length !== 2) return '';
  const upper = country.toUpperCase();
  const A = 0x41;
  const REGIONAL_A = 0x1f1e6;
  return String.fromCodePoint(
    REGIONAL_A + (upper.charCodeAt(0) - A),
    REGIONAL_A + (upper.charCodeAt(1) - A)
  );
}

/** English country name for display next to the flag. */
export function countryName(country: string | null | undefined): string {
  if (!country || country.length !== 2) return '';
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    return dn.of(country.toUpperCase()) || country.toUpperCase();
  } catch {
    return country.toUpperCase();
  }
}
