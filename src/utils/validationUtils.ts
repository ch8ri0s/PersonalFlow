// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Utility Functions
 *
 * Helper functions for email, phone, and data validation
 * Feature: 001-csv-bulk-import
 */

import * as validator from 'validator';
import { parsePhoneNumber, CountryCode } from 'libphonenumber-js';
import type { PhoneValidationResult } from '../types/bulkImport';

/**
 * Validate email address (RFC 5322)
 */
export function validateEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;

  return validator.isEmail(email.trim(), {
    allow_utf8_local_part: true,
    require_tld: true,
    allow_ip_domain: true,
  });
}

/**
 * Normalize email address
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Validate and normalize phone number
 */
export function validatePhone(
  phone: string,
  defaultCountry: CountryCode = 'US'
): PhoneValidationResult {
  if (!phone || typeof phone !== 'string') {
    return {
      is_valid: false,
      normalized: null,
      display: phone || '',
    };
  }

  try {
    const phoneNumber = parsePhoneNumber(phone, defaultCountry);

    return {
      is_valid: phoneNumber.isValid(),
      normalized: phoneNumber.isValid() ? phoneNumber.format('E.164') : null,
      display: phone.trim(),
      country_code: phoneNumber.country || null,
    };
  } catch {
    return {
      is_valid: false,
      normalized: null,
      display: phone.trim(),
      country_code: null,
    };
  }
}

/**
 * Check if value is empty or whitespace
 */
export function isEmpty(value: any): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

/**
 * Check if string contains only whitespace
 */
export function isWhitespace(value: string): boolean {
  return typeof value === 'string' && value.trim().length === 0;
}

/**
 * Validate required field
 */
export function validateRequiredField(
  value: any,
  fieldName: string
): { valid: boolean; error?: string } {
  if (isEmpty(value)) {
    return {
      valid: false,
      error: `${fieldName} is required`,
    };
  }
  return { valid: true };
}

/**
 * Validate field length
 */
export function validateLength(
  value: string,
  fieldName: string,
  min?: number,
  max?: number
): { valid: boolean; error?: string } {
  if (typeof value !== 'string') {
    return { valid: false, error: `${fieldName} must be a string` };
  }

  const length = value.trim().length;

  if (min !== undefined && length < min) {
    return {
      valid: false,
      error: `${fieldName} must be at least ${min} characters`,
    };
  }

  if (max !== undefined && length > max) {
    return {
      valid: false,
      error: `${fieldName} must be at most ${max} characters`,
    };
  }

  return { valid: true };
}

/**
 * Sanitize string value
 */
export function sanitizeString(value: any): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return String(value);
  return value.trim();
}

/**
 * Check if value looks like an email
 * More lenient than validateEmail() - just checks basic pattern
 */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+/.test(value);
}

/**
 * Check if value looks like a phone number
 */
export function looksLikePhone(value: string): boolean {
  // Contains at least 7 digits
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7;
}

/**
 * Extract domain from email
 */
export function extractEmailDomain(email: string): string | null {
  if (!email || typeof email !== 'string') return null;
  const normalized = normalizeEmail(email);
  const parts = normalized.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return parts[1];
}

/**
 * Batch validation result
 */
export interface BatchValidationResult {
  valid: number;
  invalid: number;
  errors: Array<{
    row: number;
    field: string;
    value: any;
    error: string;
  }>;
}

/**
 * Validate required fields in a row
 */
function validateRequiredFields(
  row: Record<string, any>,
  requiredFields: string[],
  rowIndex: number,
  errors: Array<{ row: number; field: string; value: any; error: string }>
): boolean {
  let allValid = true;

  for (const field of requiredFields) {
    if (isEmpty(row?.[field])) {
      errors.push({
        row: rowIndex + 1,
        field,
        value: row?.[field],
        error: `${field} is required`,
      });
      allValid = false;
    }
  }

  return allValid;
}

/**
 * Validate email field in a row
 */
function validateEmailField(
  row: Record<string, any>,
  rowIndex: number,
  errors: Array<{ row: number; field: string; value: any; error: string }>
): boolean {
  if (row?.email && !isEmpty(row.email)) {
    if (!validateEmail(row.email)) {
      errors.push({
        row: rowIndex + 1,
        field: 'email',
        value: row.email,
        error: 'Invalid email format',
      });
      return false;
    }
  }
  return true;
}

/**
 * Validate phone field in a row
 */
function validatePhoneField(
  row: Record<string, any>,
  rowIndex: number,
  errors: Array<{ row: number; field: string; value: any; error: string }>
): boolean {
  if (row?.phone && !isEmpty(row.phone)) {
    const phoneResult = validatePhone(row.phone);
    if (!phoneResult.is_valid) {
      errors.push({
        row: rowIndex + 1,
        field: 'phone',
        value: row.phone,
        error: 'Invalid phone number format',
      });
      return false;
    }
  }
  return true;
}

/**
 * Validate a single row
 */
function validateRow(
  row: Record<string, any>,
  rowIndex: number,
  requiredFields: string[],
  errors: Array<{ row: number; field: string; value: any; error: string }>
): boolean {
  const requiredValid = validateRequiredFields(
    row,
    requiredFields,
    rowIndex,
    errors
  );
  const emailValid = validateEmailField(row, rowIndex, errors);
  const phoneValid = validatePhoneField(row, rowIndex, errors);

  return requiredValid && emailValid && phoneValid;
}

/**
 * Validate batch of rows
 */
export function validateBatch(
  rows: Array<Record<string, any>>,
  requiredFields: string[]
): BatchValidationResult {
  const result: BatchValidationResult = {
    valid: 0,
    invalid: 0,
    errors: [],
  };

  for (let i = 0; i < rows.length; i++) {
    const isValid = validateRow(rows[i], i, requiredFields, result.errors);

    if (isValid) {
      result.valid++;
    } else {
      result.invalid++;
    }
  }

  return result;
}

/**
 * Find duplicate values in array
 */
export function findDuplicates<T>(
  arr: T[],
  keyExtractor: (item: T) => string
): Map<string, T[]> {
  const seen = new Map<string, T[]>();

  for (const item of arr) {
    const key = keyExtractor(item);
    if (key) {
      const existing = seen.get(key) || [];
      existing.push(item);
      seen.set(key, existing);
    }
  }

  // Filter to only duplicates (count > 1)
  const duplicates = new Map<string, T[]>();
  for (const [key, items] of seen.entries()) {
    if (items.length > 1) {
      duplicates.set(key, items);
    }
  }

  return duplicates;
}
