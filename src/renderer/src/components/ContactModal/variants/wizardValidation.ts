/**
 * Wizard Variant Validation Helpers
 *
 * Validation functions for the wizard contact creation flow.
 * Extracted for file size compliance and testability.
 */

import { isValidEmail, isValidPhone } from '../../../utils/validation';
import type { ContactFormData, EmailEntry, PhoneEntry } from '../types';

/**
 * Validate array of email entries
 */
export function validateEmailsArray(emails: EmailEntry[]): string | null {
  const validEmails = emails.filter((e) => e.value?.trim());
  if (validEmails.length === 0) return null;

  const hasInvalid = validEmails.some((e) => !isValidEmail(e.value || ''));
  return hasInvalid ? 'Please enter valid email addresses' : null;
}

/**
 * Validate array of phone entries
 */
export function validatePhonesArray(phones: PhoneEntry[]): string | null {
  const validPhones = phones.filter((p) => p.value?.trim());
  if (validPhones.length === 0) return null;

  const hasInvalid = validPhones.some((p) => !isValidPhone(p.value || ''));
  return hasInvalid ? 'Please enter valid phone numbers' : null;
}

/**
 * Validate required name fields
 */
export function validateRequiredNames(
  contactData: ContactFormData
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!contactData.firstName?.trim())
    errors.firstName = 'First name is required';
  if (!contactData.lastName?.trim()) errors.lastName = 'Last name is required';
  return errors;
}

/**
 * Validate all fields for the information step
 */
export function validateInformationStep(
  contactData: ContactFormData
): Record<string, string> {
  const nameErrors = validateRequiredNames(contactData);
  const emailError = validateEmailsArray(contactData.emails || []);
  const phoneError = validatePhonesArray(contactData.phones || []);

  return {
    ...nameErrors,
    ...(emailError ? { emails: emailError } : {}),
    ...(phoneError ? { phones: phoneError } : {}),
  };
}
