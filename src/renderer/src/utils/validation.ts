// SPDX-License-Identifier: EUPL-1.2
/**
 * Enhanced Email and Phone Validation Module
 *
 * Provides comprehensive validation for email addresses and phone numbers
 * with support for international formats, extensions, and common edge cases.
 *
 * @module validation
 */

/**
 * Validation result interface
 */
export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Enhanced email validation regex
 *
 * Supports:
 * - Standard email formats (user@domain.com)
 * - Plus addressing (user+tag@gmail.com)
 * - Subdomains (user@mail.company.com)
 * - International TLDs (.co.uk, .com.au, etc.)
 * - Numeric domains (user@123.com)
 * - Hyphens in domain names (user@my-company.com)
 *
 * Restrictions:
 * - Local part cannot start or end with a dot
 * - No consecutive dots allowed
 * - Domain must have at least one dot
 * - TLD must be at least 2 characters
 */
const EMAIL_REGEX =
  /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

/**
 * Enhanced phone validation regex
 *
 * Supports:
 * - International country codes (+1, +44, +33, +86, etc.)
 * - Various separators: dots, dashes, spaces, parentheses
 * - Extensions (ext., ext, x, extension)
 * - Multiple formatting styles:
 *   - +1 555-123-4567
 *   - +44 20 7123 4567
 *   - (555) 123-4567
 *   - 555.123.4567
 *   - +1 555-123-4567 ext. 123
 *   - +1 555-123-4567 x123
 *
 * Length constraints:
 * - Minimum 6 digits (some international numbers are short)
 * - Maximum 25 characters total (to accommodate extensions)
 */
const PHONE_REGEX =
  /^[+]?[(]?[0-9]{1,4}[)]?[-\s.]?[(]?[0-9]{1,4}[)]?[-\s.]?[0-9]{1,4}[-\s.]?[0-9]{0,9}(?:\s*(?:ext\.?|extension|x)\s*[0-9]{1,6})?$/i;

/**
 * Validates an email address format
 *
 * @param email - The email address to validate
 * @returns true if the email is valid, false otherwise
 *
 * @example
 * isValidEmail('user@example.com') // true
 * isValidEmail('user+tag@gmail.com') // true
 * isValidEmail('user@mail.company.co.uk') // true
 * isValidEmail('invalid') // false
 * isValidEmail('user@') // false
 */
export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') {
    return false;
  }

  const trimmedEmail = email.trim();

  // Empty email is not valid
  if (trimmedEmail.length === 0) {
    return false;
  }

  // Check maximum length (RFC 5321)
  if (trimmedEmail.length > 254) {
    return false;
  }

  // Check for consecutive dots
  if (trimmedEmail.includes('..')) {
    return false;
  }

  // Validate local part length (max 64 characters per RFC 5321)
  const atIndex = trimmedEmail.indexOf('@');
  if (atIndex > 64) {
    return false;
  }

  return EMAIL_REGEX.test(trimmedEmail);
}

/**
 * Validates a phone number format
 *
 * @param phone - The phone number to validate
 * @returns true if the phone number is valid, false otherwise
 *
 * @example
 * isValidPhone('+1 555-123-4567') // true
 * isValidPhone('(555) 123-4567') // true
 * isValidPhone('+44 20 7123 4567') // true
 * isValidPhone('+1 555-123-4567 ext. 123') // true
 * isValidPhone('12345') // false (too few digits)
 * isValidPhone('abc') // false
 */
export function isValidPhone(phone: string): boolean {
  if (!phone || typeof phone !== 'string') {
    return false;
  }

  const trimmedPhone = phone.trim();

  // Empty phone is not valid
  if (trimmedPhone.length === 0) {
    return false;
  }

  // Check maximum length (25 characters to accommodate extensions)
  if (trimmedPhone.length > 25) {
    return false;
  }

  // Count actual digits (excluding extension text)
  const digitsOnly = trimmedPhone.replace(/[^0-9]/g, '');

  // Minimum 6 digits (some international numbers are short)
  if (digitsOnly.length < 6) {
    return false;
  }

  // Maximum 15 digits for phone number (ITU-T E.164) plus up to 6 for extension
  if (digitsOnly.length > 21) {
    return false;
  }

  return PHONE_REGEX.test(trimmedPhone);
}

/**
 * Helper function to check email structural constraints
 * Returns error message if invalid, null if valid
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
 * Validates an email address with detailed error messages
 *
 * @param email - The email address to validate
 * @returns Object with valid boolean and optional error message
 *
 * @example
 * validateEmail('user@example.com')
 * // { valid: true }
 *
 * validateEmail('invalid')
 * // { valid: false, error: 'Email must contain an @ symbol' }
 *
 * validateEmail('user@.com')
 * // { valid: false, error: 'Invalid email format' }
 */
export function validateEmail(email: string): ValidationResult {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email is required' };
  }

  const trimmedEmail = email.trim();

  if (trimmedEmail.length === 0) {
    return { valid: false, error: 'Email is required' };
  }

  // Check structural constraints
  const structureError = checkEmailStructure(trimmedEmail);
  if (structureError) {
    return { valid: false, error: structureError };
  }

  // Final regex validation
  if (!EMAIL_REGEX.test(trimmedEmail)) {
    return { valid: false, error: 'Invalid email format' };
  }

  return { valid: true };
}

/**
 * Validates a phone number with detailed error messages
 *
 * @param phone - The phone number to validate
 * @returns Object with valid boolean and optional error message
 *
 * @example
 * validatePhone('+1 555-123-4567')
 * // { valid: true }
 *
 * validatePhone('12345')
 * // { valid: false, error: 'Phone number must have at least 6 digits' }
 *
 * validatePhone('abc')
 * // { valid: false, error: 'Phone number must contain digits' }
 */
export function validatePhone(phone: string): ValidationResult {
  if (!phone || typeof phone !== 'string') {
    return { valid: false, error: 'Phone number is required' };
  }

  const trimmedPhone = phone.trim();

  if (trimmedPhone.length === 0) {
    return { valid: false, error: 'Phone number is required' };
  }

  // Check maximum length
  if (trimmedPhone.length > 25) {
    return {
      valid: false,
      error: 'Phone number is too long (max 25 characters)',
    };
  }

  // Count actual digits
  const digitsOnly = trimmedPhone.replace(/[^0-9]/g, '');

  // Check if there are any digits
  if (digitsOnly.length === 0) {
    return { valid: false, error: 'Phone number must contain digits' };
  }

  // Minimum digits check
  if (digitsOnly.length < 6) {
    return { valid: false, error: 'Phone number must have at least 6 digits' };
  }

  // Maximum digits check
  if (digitsOnly.length > 21) {
    return {
      valid: false,
      error:
        'Phone number has too many digits (max 15 digits plus 6 for extension)',
    };
  }

  // Check for invalid characters (only allow digits, +, -, (), ., spaces, and extension keywords)
  const invalidChars = trimmedPhone
    .replace(/[0-9+\-().\s]/gi, '')
    .replace(/ext\.?|extension|x/gi, '');
  if (invalidChars.length > 0) {
    return { valid: false, error: 'Phone number contains invalid characters' };
  }

  // Final regex validation
  if (!PHONE_REGEX.test(trimmedPhone)) {
    return { valid: false, error: 'Invalid phone number format' };
  }

  return { valid: true };
}

/**
 * Export the regex patterns for direct use if needed
 */
export { EMAIL_REGEX, PHONE_REGEX };
