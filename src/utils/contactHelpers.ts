// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Helper Utilities
 * Provides helper functions for contact data manipulation and formatting
 */

import { formatEUPhone } from './euPhoneFormats';
import { normalizeLinkedInUrlOrNull } from '../shared/linkedin/normalizeUrl';

/**
 * Helper: Extract country code from browser locale
 */
function getBrowserCountryCode(): string | null {
  try {
    const locale = (
      Intl?.DateTimeFormat?.().resolvedOptions?.().locale || ''
    ).toUpperCase();
    const region = locale.split(/[-_]/)[1];
    return region && /^[A-Z]{2}$/.test(region) ? region : null;
  } catch {
    return null;
  }
}

/**
 * Helper: Extract country code from environment variables
 */
function getEnvironmentCountryCode(): string | null {
  try {
    const lang = (
      process?.env?.LANG ||
      process?.env?.LC_ALL ||
      ''
    ).toUpperCase();

    const regexMatch = extractCountryFromRegex(lang);
    if (regexMatch) return regexMatch;

    return extractCountryFromSplit(lang);
  } catch {
    return null;
  }
}

/**
 * Extract country code using regex
 */
function extractCountryFromRegex(lang: string): string | null {
  const match = lang.match(/_(?<region>[A-Z]{2})/);
  return match?.groups?.region || null;
}

/**
 * Extract country code by splitting
 */
function extractCountryFromSplit(lang: string): string | null {
  const parts = lang.split(/[_.]/);
  return parts.length > 1 && /^[A-Z]{2}$/.test(parts[1]) ? parts[1] : null;
}

/**
 * Helper: Try all country detection strategies
 */
function tryCountryDetectionStrategies(): string | null {
  const strategies = [getBrowserCountryCode, getEnvironmentCountryCode];

  for (const strategy of strategies) {
    const countryCode = strategy();
    if (countryCode) return countryCode;
  }

  return null;
}

function getDefaultCountryFromLocale(): string {
  const detectedCountry = tryCountryDetectionStrategies();
  return detectedCountry || 'CH'; // EU-first fallback: Swiss as sensible default
}

/**
 * Format phone number to E.164 format with comprehensive EU support
 */
export function formatPhoneToE164(
  phone: string,
  defaultCountry?: string
): {
  isValid: boolean;
  formatted?: string;
  displayFormat?: string;
  country?: string;
  type?: 'mobile' | 'landline' | 'unknown';
} {
  if (!phone) return { isValid: false };

  const countryForEU = (
    defaultCountry || getDefaultCountryFromLocale()
  ).toUpperCase();

  // Try EU formatting first
  const euResult = tryEUPhoneFormatting(phone, countryForEU);
  if (euResult) return euResult;

  // Fallback to legacy logic
  return fallbackToLegacyFormatting(phone, countryForEU);
}

/**
 * Try EU phone formatting
 */
function tryEUPhoneFormatting(
  phone: string,
  countryForEU: string
): ReturnType<typeof formatPhoneToE164> | null {
  const euResult = formatEUPhone(phone, countryForEU);
  if (!euResult.isValid) return null;

  // Handle French mobile numbers specially
  if (countryForEU === 'FR') {
    const frenchMobile = tryFrenchMobileFormatting(phone);
    if (frenchMobile) return frenchMobile;
  }

  return euResult;
}

/**
 * Try French mobile number formatting
 */
function tryFrenchMobileFormatting(
  phone: string
): ReturnType<typeof formatPhoneToE164> | null {
  const digits = String(phone).replaceAll(/\D/g, '');
  if (/^0[67]\d{8}$/.test(digits)) {
    const formatted = `+33${digits.slice(1)}`;
    return {
      isValid: true,
      formatted,
      displayFormat: formatted,
      country: 'FR',
      type: 'mobile',
    };
  }
  return null;
}

/**
 * Fallback to legacy US-focused formatting
 */
function fallbackToLegacyFormatting(
  phone: string,
  countryForEU: string
): ReturnType<typeof formatPhoneToE164> {
  let cleaned = phone.replaceAll(/[^\d+]/g, '');

  // If already international, accept directly
  const e164Direct = /^\+\d{8,15}$/;
  if (e164Direct.test(cleaned)) {
    return {
      isValid: true,
      formatted: cleaned,
      displayFormat: cleaned,
      country: undefined,
      type: 'unknown',
    };
  }

  // Add country code if missing
  if (!cleaned.startsWith('+')) {
    cleaned = addCountryCode(cleaned, countryForEU);
  }

  return validateAndReturnE164(cleaned);
}

/**
 * Add country code to phone number
 */
function addCountryCode(cleaned: string, countryForEU: string): string {
  const cc =
    countryForEU === 'CH' ? '+41' : countryForEU === 'FR' ? '+33' : '+1';
  // Remove leading local zero for many EU formats
  if (cleaned.startsWith('0')) {
    cleaned = cleaned.substring(1);
  }
  return `${cc}${cleaned.replaceAll(/\D/g, '')}`;
}

/**
 * Validate and return E.164 format
 */
function validateAndReturnE164(
  cleaned: string
): ReturnType<typeof formatPhoneToE164> {
  const e164Regex = /^\+\d{8,15}$/;
  const isValid = e164Regex.test(cleaned);

  if (!isValid) return { isValid: false };

  return {
    isValid: true,
    formatted: cleaned,
    displayFormat: cleaned,
    country: undefined,
    type: 'unknown',
  };
}

/**
 * Parse email to extract domain
 */
export function parseEmailDomain(email: string): string | null {
  if (!email?.includes('@')) return null;

  const parts = email.split('@');
  if (parts.length !== 2) return null;

  const domain = parts[1].toLowerCase();

  // Validate basic domain format
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;

  return domain;
}

/**
 * Extract company name from email domain
 */
export function extractCompanyFromEmail(email: string): string | null {
  const domain = parseEmailDomain(email);
  if (!domain) return null;

  // Remove common email providers
  const commonProviders = [
    'gmail.com',
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'icloud.com',
    'aol.com',
    'protonmail.com',
    'mail.com',
  ];

  if (commonProviders.includes(domain)) return null;

  // Extract company name from domain
  const parts = domain.split('.');
  if (parts.length >= 2) {
    // Get the main domain part (not TLD)
    const companyPart = parts[0];

    // Capitalize first letter
    return companyPart.charAt(0).toUpperCase() + companyPart.slice(1);
  }

  return null;
}

/**
 * Format contact name for display
 */
export function formatContactName(
  firstName: string,
  lastName: string,
  company?: string
): string {
  const nameParts: string[] = [];

  if (firstName) nameParts.push(firstName as string);
  if (lastName) nameParts.push(lastName as string);

  const fullName = nameParts.join(' ');

  if (company && fullName) {
    return `${fullName} (${company})`;
  }

  return fullName || company || 'Unknown Contact';
}

/**
 * Generate initials from name
 */
export function getInitials(firstName: string, lastName: string): string {
  const initials: string[] = [];

  if (firstName && firstName.length > 0) {
    initials.push((firstName as string)[0].toUpperCase());
  }

  if (lastName && lastName.length > 0) {
    initials.push((lastName as string)[0].toUpperCase());
  }

  return initials.join('') || '?';
}

/**
 * Normalize a LinkedIn URL to its canonical identity form.
 *
 * Delegates to the shared canonical normalizer (Story 50.1,
 * `src/shared/linkedin/normalizeUrl.ts`) so this codebase has ONE source of
 * truth for LinkedIn URL identity. Returns the canonical
 * `linkedin.com/in/<slug>` for a profile URL, or the raw input unchanged for
 * anything the canonical normalizer rejects (non-profile / invalid) — preserving
 * the "always return a string" contract this helper's callers rely on.
 */
export function normalizeLinkedInUrl(url: string): string {
  return normalizeLinkedInUrlOrNull(url) ?? url;
}

/**
 * Parse full name into first and last name
 */
export function parseFullName(fullName: string): {
  firstName: string;
  lastName: string;
} {
  if (!fullName) return { firstName: '', lastName: '' };

  const parts = fullName.trim().split(/\s+/);

  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }

  if (parts.length === 2) {
    return { firstName: parts[0], lastName: parts[1] };
  }

  // For 3+ parts, assume first part is first name, rest is last name
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

/**
 * Check if two emails are the same (case-insensitive)
 */
export function areEmailsEqual(email1: string, email2: string): boolean {
  if (!email1 || !email2) return false;
  return email1.toLowerCase().trim() === email2.toLowerCase().trim();
}

/**
 * Check if two phone numbers are the same (comparing digits only)
 */
export function arePhonesEqual(phone1: string, phone2: string): boolean {
  if (!phone1 || !phone2) return false;

  const digits1 = phone1.replaceAll(/\D/g, '');
  const digits2 = phone2.replaceAll(/\D/g, '');

  // Check if one has country code and other doesn't
  if (Math.abs(digits1.length - digits2.length) === 1) {
    const longer = digits1.length > digits2.length ? digits1 : digits2;
    const shorter = digits1.length < digits2.length ? digits1 : digits2;

    // Check if longer starts with 1 (US country code)
    if (longer.startsWith('1')) {
      return longer.substring(1) === shorter;
    }
  }

  return digits1 === digits2;
}

/**
 * Deduplicate array of values while preserving order
 */
export function deduplicateValues<
  T extends { value: string; isPrimary?: boolean },
>(values: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  let hasPrimary = false;

  for (const item of values) {
    const key = item.value.toLowerCase().trim();
    if (!seen.has(key)) {
      seen.add(key);

      // Ensure only one primary
      if (item.isPrimary) {
        if (!hasPrimary) {
          hasPrimary = true;
          result.push(item);
        } else {
          result.push({ ...item, isPrimary: false });
        }
      } else {
        result.push(item);
      }
    }
  }

  // If no primary was set, make the first one primary
  if (result.length > 0 && !hasPrimary) {
    result[0].isPrimary = true;
  }

  return result;
}

/**
 * Sort contacts by name
 */
export function sortContactsByName<
  T extends { firstName: string; lastName: string },
>(contacts: T[]): T[] {
  return [...contacts].sort((a, b) => {
    const nameA = `${a.lastName} ${a.firstName}`.toLowerCase();
    const nameB = `${b.lastName} ${b.firstName}`.toLowerCase();
    return nameA.localeCompare(nameB);
  });
}

/**
 * Generate a unique ID for contact-related entities
 */
export function generateContactId(): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 9);
  return `contact_${timestamp}_${random}`;
}
