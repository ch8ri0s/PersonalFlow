// SPDX-License-Identifier: EUPL-1.2
/**
 * Meeting ID validators by platform
 * Extracted to reduce complexity in contactValidation.ts
 */

import { ValidationResult } from '../contactValidation';

/**
 * Validate Zoom meeting ID (9-11 digits with optional hyphens)
 */
export function validateZoomMeetingId(meetingId: string): ValidationResult {
  if (!/^\d{3}[-\s]?\d{3}[-\s]?\d{3,5}$/.test(meetingId)) {
    return {
      isValid: false,
      message: 'Zoom meeting ID should be 9-11 digits (e.g., 123-456-7890)',
      severity: 'error',
    };
  }
  return { isValid: true };
}

/**
 * Validate Google Meet code (3 groups of characters: abc-defg-hij)
 */
export function validateGoogleMeetId(meetingId: string): ValidationResult {
  if (!/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(meetingId)) {
    return {
      isValid: false,
      message: 'Google Meet ID should be in format: abc-defg-hij',
      severity: 'error',
    };
  }
  return { isValid: true };
}

/**
 * Validate Teams meeting ID (lenient validation)
 */
export function validateTeamsMeetingId(meetingId: string): ValidationResult {
  if (meetingId.length < 10 || meetingId.length > 50) {
    return {
      isValid: false,
      message: 'Teams meeting ID appears to be invalid',
      severity: 'warning',
    };
  }
  return { isValid: true };
}

/**
 * Validate WebEx meeting number (9-10 digits)
 */
export function validateWebexMeetingId(meetingId: string): ValidationResult {
  if (!/^\d{9,10}$/.test(meetingId)) {
    return {
      isValid: false,
      message: 'WebEx meeting number should be 9-10 digits',
      severity: 'error',
    };
  }
  return { isValid: true };
}

/**
 * Validate generic meeting ID (minimum length check)
 */
export function validateOtherMeetingId(meetingId: string): ValidationResult {
  if (meetingId.length < 3) {
    return {
      isValid: false,
      message: 'Meeting ID is too short',
      severity: 'error',
    };
  }
  return { isValid: true };
}

/**
 * Platform validator mapping
 */
export const MEETING_VALIDATORS: Record<
  string,
  (id: string) => ValidationResult
> = {
  zoom: validateZoomMeetingId,
  'google-meet': validateGoogleMeetId,
  teams: validateTeamsMeetingId,
  webex: validateWebexMeetingId,
  other: validateOtherMeetingId,
};
