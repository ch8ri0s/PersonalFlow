// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Method Validation Utilities
 *
 * Validates arrays of contact methods (emails, phones, meeting IDs).
 * Extracted from contactValidation.ts for file size compliance.
 */

import { MEETING_VALIDATORS } from './meetingIdValidators';

// Local interfaces to avoid circular imports
export interface ValidationResult {
  isValid: boolean;
  message?: string;
  severity?: 'error' | 'warning' | 'info';
}

export interface FieldValidationError {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ContactMethodEntry {
  id: string;
  value: string;
  isPrimary: boolean;
  isValid?: boolean;
  validationMessage?: string;
}

export interface MeetingIDEntry {
  id: string;
  platform: 'zoom' | 'google-meet' | 'teams' | 'webex' | 'other';
  meetingId: string;
  isPrimary: boolean;
  isValid?: boolean;
  validationMessage?: string;
}

/**
 * Validate meeting ID for a specific platform
 */
function validateMeetingId(
  platform: string,
  meetingId: string
): ValidationResult {
  if (!meetingId || meetingId.trim() === '') {
    return {
      isValid: false,
      message: 'Meeting ID is required',
      severity: 'error',
    };
  }

  const trimmedId = meetingId.trim();
  const validator = MEETING_VALIDATORS[platform] || MEETING_VALIDATORS.other;
  return validator(trimmedId);
}

/**
 * Validate array of contact methods (emails or phones)
 */
export function validateContactMethods(
  methods: ContactMethodEntry[],
  validator: (value: string) => ValidationResult,
  methodType: string,
  errors: Record<string, FieldValidationError>
): void {
  methods.forEach((method: ContactMethodEntry, index: number) => {
    if (!method.value) return;

    const result = validator(method.value);
    if (result.isValid || !result.message) return;

    errors[`${methodType}_${index}`] = {
      field: `${methodType}s[${index}]`,
      message: result.message,
      severity:
        (result.severity === 'info' ? 'warning' : result.severity) || 'error',
    };
  });
}

/**
 * Validate array of meeting IDs
 */
export function validateMeetingIds(
  meetingIds: MeetingIDEntry[],
  errors: Record<string, FieldValidationError>
): void {
  meetingIds.forEach((meeting: MeetingIDEntry, index: number) => {
    if (!meeting.meetingId) return;

    const result = validateMeetingId(meeting.platform, meeting.meetingId);
    if (result.isValid || !result.message) return;

    errors[`meeting_${index}`] = {
      field: `meetingIds[${index}]`,
      message: result.message,
      severity:
        (result.severity === 'info' ? 'warning' : result.severity) || 'error',
    };
  });
}

/**
 * Check if at least one contact method exists
 */
export function validateAtLeastOneContactMethod(
  formData: Record<string, any>,
  errors: Record<string, FieldValidationError>
): boolean {
  const hasEmail = formData.emails?.some((email: ContactMethodEntry) =>
    email.value?.trim()
  );
  const hasPhone = formData.phones?.some((phone: ContactMethodEntry) =>
    phone.value?.trim()
  );

  if (!hasEmail && !hasPhone) {
    errors['contact_methods'] = {
      field: 'contact_methods',
      message: 'Please provide at least one email address or phone number',
      severity: 'warning',
    };
    return true;
  }

  return false;
}
