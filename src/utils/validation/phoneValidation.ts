// SPDX-License-Identifier: EUPL-1.2
/**
 * Phone number validation and formatting functions
 */

import type { ValidationResult } from './types';
import { SECURITY_LIMITS } from './types';

/**
 * Format phone number to international standard (E.164 format)
 * Attempts to add country code if missing
 */
export function formatPhoneNumber(
  phone: string,
  defaultCountryCode: string = '+1'
): string {
  if (!phone || typeof phone !== 'string') return '';

  // Remove all non-digit characters except +
  const cleaned = phone.replace(/[^\d+]/g, '');

  // If it starts with +, it's already international format
  if (cleaned.startsWith('+')) {
    return cleaned;
  }

  // If it starts with 00, replace with +
  if (cleaned.startsWith('00')) {
    return '+' + cleaned.substring(2);
  }

  // If it starts with 1 and is 11 digits (US/Canada), add +
  if (cleaned.startsWith('1') && cleaned.length === 11) {
    return '+' + cleaned;
  }

  // If it's 10 digits and default is US/Canada, add +1
  if (cleaned.length === 10 && defaultCountryCode === '+1') {
    return '+1' + cleaned;
  }

  // If it's 7+ digits without country code, add default country code
  if (cleaned.length >= 7 && !cleaned.startsWith('+')) {
    return defaultCountryCode + cleaned;
  }

  // Return as-is if already properly formatted
  return cleaned.startsWith('+') ? cleaned : defaultCountryCode + cleaned;
}

/**
 * Get country code suggestions based on phone number patterns
 */
export function detectCountryCode(phone: string): string | null {
  if (!phone) return null;

  const cleaned = phone.replace(/[^\d]/g, '');

  // Common country code patterns
  if (cleaned.length === 10) return '+1'; // US/Canada
  if (cleaned.startsWith('44') && cleaned.length === 13) return '+44'; // UK
  if (cleaned.startsWith('33') && cleaned.length === 11) return '+33'; // France
  if (cleaned.startsWith('49') && cleaned.length === 12) return '+49'; // Germany
  if (cleaned.startsWith('86') && cleaned.length === 13) return '+86'; // China
  if (cleaned.startsWith('81') && cleaned.length === 12) return '+81'; // Japan
  if (cleaned.startsWith('91') && cleaned.length === 12) return '+91'; // India

  return null;
}

/**
 * Enhanced phone number validation with international formatting
 */
export function validateAndFormatPhone(
  phone: string,
  defaultCountryCode: string = '+1'
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!phone || typeof phone !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' }; // Phone is optional
  }

  const trimmedPhone = phone.trim();

  // Length validation
  if (trimmedPhone.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    errors.push(
      `Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`
    );
  }

  // Security checks
  if (/[<>'"\\]/.test(trimmedPhone)) {
    errors.push('Phone number contains potentially dangerous characters');
  }

  // Format the phone number
  let formattedPhone = '';
  try {
    // Detect country code if possible
    const detectedCountryCode = detectCountryCode(trimmedPhone);
    const countryCodeToUse = detectedCountryCode || defaultCountryCode;

    formattedPhone = formatPhoneNumber(trimmedPhone, countryCodeToUse);

    // Validate the formatted phone number (E.164 format)
    const phoneRegex = /^\+[1-9]\d{6,14}$/;

    if (!phoneRegex.test(formattedPhone)) {
      errors.push(
        'Invalid phone number format. Use international format (+1234567890)'
      );
    }

    // Add warning if country code was auto-detected or added
    if (detectedCountryCode && detectedCountryCode !== defaultCountryCode) {
      warnings.push(`Auto-detected country code: ${detectedCountryCode}`);
    } else if (
      !trimmedPhone.startsWith('+') &&
      !trimmedPhone.startsWith('00')
    ) {
      warnings.push(`Added default country code: ${countryCodeToUse}`);
    }
  } catch (_formatError) {
    errors.push('Unable to format phone number to international standard');
    formattedPhone = trimmedPhone;
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: formattedPhone,
  };
}

/**
 * Comprehensive phone number validation (legacy function for backward compatibility)
 * @deprecated Use validateAndFormatPhone instead for enhanced formatting
 */
export function validatePhone(phone: string): ValidationResult {
  // Delegate to new enhanced function with default country code
  return validateAndFormatPhone(phone, '+1');
}

/**
 * Basic phone number digit-count validation
 * Returns true when the input has a plausible number of digits (7–15)
 */
export function validatePhoneNumber(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;

  // Remove all non-digit characters for validation
  const digitsOnly = phone.replace(/\D/g, '');

  // Check for reasonable phone number length (7-15 digits)
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

/**
 * Enhanced phone validation with detailed error reporting
 * Returns ValidationResult instead of boolean for comprehensive testing
 */
export function validatePhoneEnhanced(phone: string): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!phone || typeof phone !== 'string') {
    errors.push('Phone number is required and must be a string');
    return { isValid: false, errors, warnings };
  }

  const trimmedPhone = phone.trim();

  // Length validation
  if (trimmedPhone.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    errors.push(
      `Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`
    );
  }

  // Security checks - XSS and script injection
  if (
    /<[\s\S]*?script[\s\S]*?>/i.test(trimmedPhone) ||
    /javascript:/i.test(trimmedPhone) ||
    /vbscript:/i.test(trimmedPhone) ||
    /on\w+\s*=/i.test(trimmedPhone)
  ) {
    errors.push('Phone number contains potentially dangerous content');
  }

  // SQL injection detection
  if (
    /['";]|(\b(OR|AND)\b.*['";])|(\b(SELECT|INSERT|UPDATE|DELETE|DROP)\b)/i.test(
      trimmedPhone
    )
  ) {
    errors.push('Phone number contains potentially dangerous SQL patterns');
  }

  // Basic phone format validation
  // Note: inside character class, +, (, ), . don't need escaping
  const phoneRegex =
    /^[+]?[1-9]\d{0,3}[-.\s]?[(]?\d{1,4}[)]?[-.\s]?\d{1,4}[-.\s]?\d{1,9}$/;
  if (!phoneRegex.test(trimmedPhone.replace(/\s/g, ''))) {
    errors.push('Invalid phone number format');
  }

  // Clean up phone number for sanitized value
  const cleanPhone = trimmedPhone.replace(/[^\d+\-()\s.]/g, '');

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: cleanPhone,
  };
}
