// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types and constants for validation modules
 */

// Validation result interface
export interface ValidationResult<T = unknown> {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedValue?: T;
}

// File validation result interface
export interface FileValidationResult extends ValidationResult {
  fileInfo?: {
    name: string;
    size: number;
    type: string;
    extension: string;
    isSecure: boolean;
  };
}

// Field configuration interface
export interface FieldConfig {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  allowHtml?: boolean;
  sanitize?: boolean;
  customValidator?: (value: any) => ValidationResult;
}

// Contact validation schema interface
export interface ContactValidationSchema {
  [key: string]: FieldConfig;
}

// Security constants
export const SECURITY_LIMITS = {
  MAX_FIELD_LENGTH: 1000,
  MAX_TEXT_LENGTH: 10000,
  MAX_URL_LENGTH: 2048,
  MAX_EMAIL_LENGTH: 254, // RFC 5321 standard
  MAX_PHONE_LENGTH: 20,
  MAX_NAME_LENGTH: 100,
  MAX_COMPANY_LENGTH: 200,
  MAX_JOB_TITLE_LENGTH: 150,
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_CSV_RECORDS: 10000,
  MAX_FILENAME_LENGTH: 255,
} as const;
