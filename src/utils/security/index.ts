// SPDX-License-Identifier: EUPL-1.2
/**
 * Security Utilities Module
 * Exports all security-related functions
 */

export {
  sanitizeHTML,
  sanitizeSQL,
  validateUUID,
  sanitizeFilePath,
  escapeRegExp,
  isValidURL,
  sanitizeEmail,
  sanitizePhone,
  sanitizeLogMessage,
  truncateString,
  hashString,
} from './inputSanitization';

export {
  sanitizeErrorForDisplay,
  sanitizeComponentStack,
  hashErrorForReporting,
  getSafeErrorContext,
  isSafeToDisplay,
} from './errorSanitization';
