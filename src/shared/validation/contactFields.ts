// SPDX-License-Identifier: EUPL-1.2
/**
 * Canonical Contact Field Validators
 *
 * Single source of truth for email and phone validation across the
 * Electron main process, renderer process, and shared modules.
 *
 * Result shape uses `{ valid, error }` (the canonical Phase 1.1 design).
 * Subsequent migration PRs (1.1c-e) will route all callers through these
 * functions; do not introduce new validator implementations elsewhere.
 *
 * @module shared/validation/contactFields
 */

import { parsePhoneNumber } from 'libphonenumber-js';

/**
 * Result of a validation call.
 *
 * - `valid: true` and `error` is omitted for successful validation.
 * - `valid: false` and `error` contains a human-readable reason for the
 *   failure suitable for surfacing to end users (callers may translate).
 */
export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * RFC-style email regex.
 *
 * Supports:
 * - Standard email formats (user@domain.com)
 * - Plus addressing (user+tag@gmail.com)
 * - Subdomains (user@mail.company.com)
 * - International TLDs (.co.uk, .com.au, ...)
 * - Numeric domains (user@123.com)
 * - Hyphens in domain labels (user@my-company.com)
 *
 * Restrictions enforced by the regex:
 * - Local part cannot start or end with a dot
 * - No consecutive dots allowed
 * - Domain must have at least one dot
 * - TLD must be at least 2 alphabetic characters
 */
const EMAIL_REGEX =
  /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

/**
 * Internal helper: structural pre-checks for email strings.
 * Returns a human-readable error message when something is wrong, or
 * `null` when the string is structurally acceptable (the regex is then
 * applied separately for final format validation).
 */
function checkEmailStructure(email: string): string | null {
  if (email.length > 254) {
    return 'Email address is too long (max 254 characters)';
  }

  if (!email.includes('@')) {
    return 'Email must contain an @ symbol';
  }

  if (email.includes('..')) {
    return 'Email cannot contain consecutive dots';
  }

  const atIndex = email.indexOf('@');
  if (atIndex > 64) {
    return 'Email local part is too long (max 64 characters before @)';
  }

  const domain = email.substring(atIndex + 1);
  if (!domain || domain.length === 0) {
    return 'Email must have a domain after @';
  }

  if (!domain.includes('.')) {
    return 'Email domain must include a TLD (e.g., .com, .org)';
  }

  return null;
}

/**
 * Validates an email address.
 *
 * Performs structural validation (length limits, presence of `@`,
 * consecutive-dot rejection, TLD presence) followed by an RFC-style
 * regex check. Trims surrounding whitespace before evaluation.
 *
 * Treats empty/null/undefined input as a hard validation failure with
 * `error: 'Email is required'`. Callers that want to allow an empty
 * field (optional contact methods) MUST short-circuit before invoking
 * this function.
 *
 * @param email - The email address to validate. Non-string values
 *   (including `null`/`undefined` and runtime type drift) are treated
 *   as missing input.
 * @returns `{ valid: true }` on success, otherwise
 *   `{ valid: false, error: '<reason>' }`.
 *
 * @example
 * validateEmail('user@example.com');         // { valid: true }
 * validateEmail('user+tag@gmail.com');       // { valid: true }
 * validateEmail('');                         // { valid: false, error: 'Email is required' }
 * validateEmail('invalid');                  // { valid: false, error: 'Email must contain an @ symbol' }
 * validateEmail('user..name@example.com');   // { valid: false, error: 'Email cannot contain consecutive dots' }
 */
export function validateEmail(email: string): ValidationResult {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email is required' };
  }

  const trimmedEmail = email.trim();

  if (trimmedEmail.length === 0) {
    return { valid: false, error: 'Email is required' };
  }

  const structureError = checkEmailStructure(trimmedEmail);
  if (structureError) {
    return { valid: false, error: structureError };
  }

  if (!EMAIL_REGEX.test(trimmedEmail)) {
    return { valid: false, error: 'Invalid email format' };
  }

  return { valid: true };
}

/**
 * Validates a phone number using `libphonenumber-js`.
 *
 * Parses the input with `parsePhoneNumber` (which detects the country
 * from a leading `+<country-code>` prefix or other contextual cues) and
 * verifies the result with `.isValid()`. Any thrown parser error
 * (e.g. `ParseError: NOT_A_NUMBER`) is caught and surfaced as a generic
 * "valid number with country code" failure.
 *
 * Treats empty/null/undefined input as a hard validation failure with
 * `error: 'Phone number is required'`. Callers that want to allow an
 * empty field (optional contact methods) MUST short-circuit before
 * invoking this function.
 *
 * Note: `libphonenumber-js` is permissive about formatting (spaces,
 * dashes, parentheses, dots) — only the digits and country code matter
 * for validity.
 *
 * @param phone - The phone number to validate. Non-string values are
 *   treated as missing input.
 * @returns `{ valid: true }` on success, otherwise
 *   `{ valid: false, error: '<reason>' }`.
 *
 * @example
 * validatePhone('+1 555-123-4567');     // { valid: true }
 * validatePhone('+44 20 7123 4567');    // { valid: true }
 * validatePhone('');                    // { valid: false, error: 'Phone number is required' }
 * validatePhone('abc');                 // { valid: false, error: 'Please enter a valid phone number with country code' }
 * validatePhone('12345');               // { valid: false, error: 'Please enter a valid phone number with country code' }
 */
export function validatePhone(phone: string): ValidationResult {
  if (!phone || typeof phone !== 'string') {
    return { valid: false, error: 'Phone number is required' };
  }

  const trimmedPhone = phone.trim();

  if (trimmedPhone.length === 0) {
    return { valid: false, error: 'Phone number is required' };
  }

  try {
    const phoneNumber = parsePhoneNumber(trimmedPhone);

    if (!phoneNumber || !phoneNumber.isValid()) {
      return {
        valid: false,
        error: 'Please enter a valid phone number with country code',
      };
    }

    return { valid: true };
  } catch {
    return {
      valid: false,
      error: 'Please enter a valid phone number with country code',
    };
  }
}
