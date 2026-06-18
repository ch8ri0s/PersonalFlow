// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared validation result type.
 *
 * Extracted to a leaf module so the sibling validators (meetingIdValidators,
 * contactMethodValidation) and the contactValidation aggregator can all share
 * it WITHOUT importing back into contactValidation — which previously formed a
 * runtime import cycle (contactValidation <-> meetingIdValidators).
 */
export interface ValidationResult {
  isValid: boolean;
  message?: string;
  severity?: 'error' | 'warning' | 'info';
}
