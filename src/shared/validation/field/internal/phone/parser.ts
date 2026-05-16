// SPDX-License-Identifier: EUPL-1.2
import {
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js';

export interface PhoneParseSuccess {
  ok: true;
  e164: string;
  parsed: PhoneNumber;
}

export interface PhoneParseFailure {
  ok: false;
  message: string;
}

export type PhoneParseResult = PhoneParseSuccess | PhoneParseFailure;

const GENERIC_FAILURE_MESSAGE =
  'Please enter a valid phone number with country code';

export function parseAndValidate(
  input: string,
  defaultCountry?: CountryCode
): PhoneParseResult {
  try {
    const parsed = parsePhoneNumberFromString(input, defaultCountry);
    if (!parsed || !parsed.isValid()) {
      return { ok: false, message: GENERIC_FAILURE_MESSAGE };
    }
    return { ok: true, e164: parsed.number, parsed };
  } catch {
    return { ok: false, message: GENERIC_FAILURE_MESSAGE };
  }
}

export function formatE164ForDisplay(
  e164: string,
  style: 'national' | 'international' = 'international'
): string {
  try {
    const parsed = parsePhoneNumberFromString(e164);
    if (!parsed) return e164;
    return style === 'national'
      ? parsed.formatNational()
      : parsed.formatInternational();
  } catch {
    return e164;
  }
}
