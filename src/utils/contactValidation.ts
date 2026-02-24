// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Form Validation Utilities
 * Provides comprehensive validation for all contact form fields
 */

import {
  ContactFormData,
  ValidationResult,
  FieldErrors,
} from '../types/contactModal';

/**
 * Validate email format
 */
export function validateEmail(
  email: string,
  options?: { allowPartial?: boolean }
): boolean {
  if (!email) return false;

  // Allow partial emails during typing if specified
  if (options?.allowPartial) {
    // Don't validate incomplete emails during typing
    if (!email.includes('@') || email.endsWith('@')) {
      return true;
    }
    // If it has @ but no domain complete yet, allow it
    const parts = email.split('@');
    if (parts.length === 2 && !parts[1].includes('.')) {
      return true;
    }
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number format
 */
export function validatePhone(phone: string): {
  isValid: boolean;
  formatted?: string;
} {
  if (!phone) return { isValid: false };

  // Remove all non-digit characters
  const digitsOnly = phone.replace(/\D/g, '');

  // Check for valid length - must be at least 7 digits, but not less than 7
  // Also reject things like '123' or very short numbers
  const isValid = digitsOnly.length >= 7 && digitsOnly.length <= 15;

  // Additional check - if it contains letters, it's invalid
  if (/[a-zA-Z]/.test(phone)) {
    return { isValid: false };
  }

  return {
    isValid,
    formatted: isValid ? phone.replace(/[^\d+]/g, '') : undefined,
  };
}

/**
 * Validate LinkedIn URL format
 */
export function validateLinkedInUrl(url: string): boolean {
  if (!url) return false;

  // Allow with or without protocol
  const linkedinRegex = /^(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+\/?$/;
  return linkedinRegex.test(url);
}

/**
 * Validate required fields
 */
export function validateRequiredFields(formData: Partial<ContactFormData>): {
  isValid: boolean;
  errors: string[];
  sanitizedData?: Partial<ContactFormData>;
} {
  const errors: string[] = [];
  const sanitizedData: Partial<ContactFormData> = {};

  validateAndSanitizeName(formData, 'firstName', errors, sanitizedData);
  validateAndSanitizeName(formData, 'lastName', errors, sanitizedData);
  copyOptionalFields(formData, sanitizedData);

  return {
    isValid: errors.length === 0,
    errors,
    sanitizedData: errors.length === 0 ? sanitizedData : undefined,
  };
}

/**
 * Validate and sanitize a name field
 */
function validateAndSanitizeName(
  formData: Partial<ContactFormData>,
  fieldName: 'firstName' | 'lastName',
  errors: string[],
  sanitizedData: Partial<ContactFormData>
): void {
  const value = formData[fieldName]?.trim();
  if (!value) {
    const displayName = fieldName === 'firstName' ? 'First name' : 'Last name';
    errors.push(`${displayName} is required`);
  } else {
    sanitizedData[fieldName] = value;
  }
}

/**
 * Copy optional fields to sanitized data
 */
function copyOptionalFields(
  formData: Partial<ContactFormData>,
  sanitizedData: Partial<ContactFormData>
): void {
  if (formData.emails) sanitizedData.emails = formData.emails;
  if (formData.phones) sanitizedData.phones = formData.phones;
  if (formData.company) sanitizedData.company = formData.company;
  if (formData.linkedinUrl) sanitizedData.linkedinUrl = formData.linkedinUrl;
  if (formData.notes) sanitizedData.notes = formData.notes;
}

/**
 * Validate entire contact form
 */
export function validateContactForm(
  formData: ContactFormData
): ValidationResult {
  const fieldErrors: FieldErrors = {};
  let errorCount = 0;

  errorCount += validateFormNames(formData, fieldErrors);
  errorCount += validateFormEmails(formData, fieldErrors);
  errorCount += validateFormPhones(formData, fieldErrors);
  errorCount += validateFormLinkedInUrl(formData, fieldErrors);

  return {
    isValid: errorCount === 0,
    fieldErrors,
    errorCount,
  };
}

/**
 * Validate form name fields
 */
function validateFormNames(
  formData: ContactFormData,
  fieldErrors: FieldErrors
): number {
  let errorCount = 0;

  if (!formData.firstName?.trim()) {
    fieldErrors.firstName = ['First name is required'];
    errorCount++;
  }

  if (!formData.lastName?.trim()) {
    fieldErrors.lastName = ['Last name is required'];
    errorCount++;
  }

  return errorCount;
}

/**
 * Validate form email fields
 */
function validateFormEmails(
  formData: ContactFormData,
  fieldErrors: FieldErrors
): number {
  if (!formData.emails || formData.emails.length === 0) {
    return 0;
  }

  let errorCount = 0;
  const emailErrors = formData.emails.map((email) => {
    if (!validateEmail(email.value)) {
      errorCount++;
      return ['Invalid email format'];
    }
    return null;
  });

  if (emailErrors.some((err) => err !== null)) {
    fieldErrors.emails = emailErrors;
  }

  return errorCount;
}

/**
 * Validate form phone fields
 */
function validateFormPhones(
  formData: ContactFormData,
  fieldErrors: FieldErrors
): number {
  if (!formData.phones || formData.phones.length === 0) {
    return 0;
  }

  let errorCount = 0;
  const phoneErrors = formData.phones.map((phone) => {
    const validation = validatePhone(phone.value);
    if (!validation.isValid) {
      errorCount++;
      return ['Invalid phone number'];
    }
    return null;
  });

  if (phoneErrors.some((err) => err !== null)) {
    fieldErrors.phones = phoneErrors;
  }

  return errorCount;
}

/**
 * Validate form LinkedIn URL
 */
function validateFormLinkedInUrl(
  formData: ContactFormData,
  fieldErrors: FieldErrors
): number {
  if (formData.linkedinUrl && !validateLinkedInUrl(formData.linkedinUrl)) {
    fieldErrors.linkedinUrl = ['Invalid LinkedIn URL format'];
    return 1;
  }
  return 0;
}

/**
 * Format validation errors for display
 */
export function formatValidationErrors(errors: FieldErrors): string[] {
  const formatted: string[] = [];

  Object.entries(errors).forEach(([field, error]) => {
    if (Array.isArray(error)) {
      // Handle array fields like emails/phones
      error.forEach((err, index) => {
        if (err && err.length > 0) {
          formatted.push(`${field}[${index}]: ${err.join(', ')}`);
        }
      });
    } else if (error && error.length > 0) {
      formatted.push(`${field}: ${error.join(', ')}`);
    }
  });

  return formatted;
}

/**
 * Helper: Check if basic form fields have changed
 */
function hasBasicFieldChanges(
  original: ContactFormData,
  current: ContactFormData
): boolean {
  if (original.firstName !== current.firstName) return true;
  if (original.lastName !== current.lastName) return true;
  if (original.company !== current.company) return true;
  if (original.linkedinUrl !== current.linkedinUrl) return true;
  if (original.notes !== current.notes) return true;
  return false;
}

/**
 * Helper: Check if arrays have different lengths
 */
function arraysHaveDifferentLength<T>(arr1?: T[], arr2?: T[]): boolean {
  return arr1?.length !== arr2?.length;
}

/**
 * Helper: Check if contact method arrays (emails/phones) have changed
 */
function hasContactMethodChanges<
  T extends { value: string; isPrimary?: boolean },
>(original?: T[], current?: T[]): boolean {
  if (arraysHaveDifferentLength(original, current)) return true;

  if (original) {
    for (let i = 0; i < original.length; i++) {
      if (original[i].value !== current?.[i]?.value) return true;
      if (original[i].isPrimary !== current?.[i]?.isPrimary) return true;
    }
  }

  return false;
}

/**
 * Check if form has any changes
 */
export function hasFormChanges(
  original: ContactFormData,
  current: ContactFormData
): boolean {
  if (hasBasicFieldChanges(original, current)) return true;
  if (hasContactMethodChanges(original.emails, current.emails)) return true;
  if (hasContactMethodChanges(original.phones, current.phones)) return true;
  return false;
}
