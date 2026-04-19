// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation barrel — re-exports all validation symbols for backward compatibility.
 *
 * Import from this module (or from `../validation`) to access any validation
 * function without knowing which domain module it lives in.
 */

export type {
  ValidationResult,
  FileValidationResult,
  FieldConfig,
  ContactValidationSchema,
} from './types';

export { SECURITY_LIMITS } from './types';

export {
  detectXSSPatterns,
  sanitizeHtml,
  preventCsvInjection,
  sanitizeInput,
  sanitizeFileName,
  validateSQLInput,
} from './sanitization';

export { validateFileUpload } from './fileValidation';

export { validateEmail, validateEmailEnhanced } from './emailValidation';

export {
  formatPhoneNumber,
  detectCountryCode,
  validateAndFormatPhone,
  validatePhone,
  validatePhoneNumber,
  validatePhoneEnhanced,
} from './phoneValidation';

export { validateURL, validateUrl } from './urlValidation';

export {
  formatToPascalCase,
  validateTextField,
  validateCSVField,
  validateInput,
} from './textValidation';

export {
  CONTACT_VALIDATION_SCHEMA,
  validateContact,
  validateCSVData,
  logValidationResult,
} from './contactValidation';
