/**
 * Comprehensive Input Validation & Sanitization Utility
 * 
 * This module provides robust validation and sanitization for all PersonalFlow CRM inputs,
 * addressing security vulnerabilities identified in the code review.
 * 
 * Security Features:
 * - XSS prevention through HTML sanitization
 * - SQL injection prevention through parameterized validation
 * - File upload validation and size limits
 * - Comprehensive email/phone/URL validation
 * - CSV injection attack prevention
 * - Field length and character restrictions
 */

// Conditional DOMPurify import for browser environment only
let DOMPurify: any = null;
try {
  // Only import DOMPurify in browser environment
  if (typeof window !== 'undefined') {
    DOMPurify = require('dompurify');
  }
} catch (error) {
  // DOMPurify not available in Node.js environment, use fallback
}

import { logger } from './logger.js';

// Validation result interface
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedValue?: any;
}

// Field validation configuration
export interface FieldConfig {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  sanitize?: boolean;
  allowHtml?: boolean;
  customValidator?: (value: any) => ValidationResult;
}

// Contact validation schema
export interface ContactValidationSchema {
  first_name: FieldConfig;
  last_name: FieldConfig;
  email: FieldConfig;
  phone?: FieldConfig;
  company?: FieldConfig;
  job_title?: FieldConfig;
  notes?: FieldConfig;
  linkedin?: FieldConfig;
  twitter?: FieldConfig;
  website?: FieldConfig;
  [key: string]: FieldConfig | undefined;
}

// Security constants
const SECURITY_LIMITS = {
  MAX_FIELD_LENGTH: 1000,
  MAX_TEXT_LENGTH: 10000,
  MAX_URL_LENGTH: 2048,
  MAX_EMAIL_LENGTH: 254, // RFC 5321 standard
  MAX_PHONE_LENGTH: 20,
  MAX_NAME_LENGTH: 100,
  MAX_COMPANY_LENGTH: 200,
  MAX_JOB_TITLE_LENGTH: 150,
} as const;

// Dangerous patterns for CSV injection prevention
const CSV_INJECTION_PATTERNS = [
  /^[=@+-]/,  // Starts with formula characters
  new RegExp('[\x00-\x1F]'),  // Control characters (0-31)
  new RegExp('[\x7F-\x9F]'),  // Extended control characters (127-159)
];

// Common XSS patterns
const XSS_PATTERNS = [
  /<script/i,
  /javascript:/i,
  /on\w+\s*=/i,
  /<iframe/i,
  /<object/i,
  /<embed/i,
  /<link/i,
  /<meta/i,
];

/**
 * Comprehensive email validation with security checks
 */
export function validateEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  
  // More permissive email regex without unnecessary escapes
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email.trim());
}

/**
 * Format text to Pascal Case (proper case)
 * Handles names, companies, job titles with international character support
 */
export function formatToPascalCase(str: string): string {
  if (!str || typeof str !== 'string') return '';
  
  return str
    .trim()
    .toLowerCase()
    .split(/[\s\-_]+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Format phone number to international standard (E.164 format)
 * Attempts to add country code if missing
 */
export function formatPhoneNumber(phone: string, defaultCountryCode: string = '+1'): string {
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
export function validateAndFormatPhone(phone: string, defaultCountryCode: string = '+1'): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!phone || typeof phone !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' }; // Phone is optional
  }

  const trimmedPhone = phone.trim();

  // Length validation
  if (trimmedPhone.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    errors.push(`Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`);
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
      errors.push('Invalid phone number format. Use international format (+1234567890)');
    }
    
    // Add warning if country code was auto-detected or added
    if (detectedCountryCode && detectedCountryCode !== defaultCountryCode) {
      warnings.push(`Auto-detected country code: ${detectedCountryCode}`);
    } else if (!trimmedPhone.startsWith('+') && !trimmedPhone.startsWith('00')) {
      warnings.push(`Added default country code: ${countryCodeToUse}`);
    }
    
  } catch (formatError) {
    errors.push('Unable to format phone number to international standard');
    formattedPhone = trimmedPhone;
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: formattedPhone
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
 * URL validation with security checks
 */
export function validateURL(url: string, fieldName: string = 'URL'): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!url || typeof url !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' }; // URLs are optional
  }

  const trimmedUrl = url.trim();

  // Length validation
  if (trimmedUrl.length > SECURITY_LIMITS.MAX_URL_LENGTH) {
    errors.push(`${fieldName} exceeds maximum length of ${SECURITY_LIMITS.MAX_URL_LENGTH} characters`);
  }

  // Check for suspicious patterns first
  if (/javascript:|data:|vbscript:|file:/i.test(trimmedUrl)) {
    errors.push(`${fieldName} contains potentially dangerous protocol`);
    return {
      isValid: false,
      errors,
      warnings,
      sanitizedValue: trimmedUrl
    };
  }

  // URL format validation
  try {
    const urlObj = new URL(trimmedUrl);
    
    // Only allow safe protocols
    const allowedProtocols = ['http:', 'https:'];
    if (!allowedProtocols.includes(urlObj.protocol)) {
      errors.push(`${fieldName} must use HTTP or HTTPS protocol`);
    }

  } catch (urlError) {
    errors.push(`Invalid ${fieldName} format`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: trimmedUrl
  };
}

/**
 * Text field validation with XSS protection
 */
export function validateTextField(
  value: string, 
  fieldName: string, 
  config: FieldConfig = {}
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value && config.required) {
    return { isValid: false, errors: [`${fieldName} is required`], warnings: [] };
  }

  if (!value || typeof value !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' };
  }

  let sanitizedValue = value.trim();

  // Length validation
  const maxLength = config.maxLength || SECURITY_LIMITS.MAX_FIELD_LENGTH;
  if (sanitizedValue.length > maxLength) {
    errors.push(`${fieldName} exceeds maximum length of ${maxLength} characters`);
  }

  const minLength = config.minLength || 0;
  if (config.required && sanitizedValue.length < minLength) {
    errors.push(`${fieldName} must be at least ${minLength} characters`);
  }

  // Pattern validation
  if (config.pattern && !config.pattern.test(sanitizedValue)) {
    errors.push(`${fieldName} format is invalid`);
  }

  // XSS protection
  if (!config.allowHtml) {
    // Check for dangerous patterns
    for (const pattern of XSS_PATTERNS) {
      if (pattern.test(sanitizedValue)) {
        errors.push(`${fieldName} contains potentially dangerous content`);
        break;
      }
    }

    // Sanitize if requested
    if (config.sanitize) {
      if (DOMPurify) {
        sanitizedValue = DOMPurify.sanitize(sanitizedValue, { 
          ALLOWED_TAGS: [],
          ALLOWED_ATTR: []
        });
      } else {
        // Fallback sanitization without DOMPurify (for Node.js environment)
        sanitizedValue = sanitizedValue
          .replace(/[<>]/g, '') // Remove basic HTML characters
          .replace(/javascript:/gi, '') // Remove javascript: protocol
          .replace(/on\w+=/gi, ''); // Remove event handlers
      }
    }
  }

  // Check for control characters using string constructor
  const controlCharRegex = new RegExp('[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]', 'g');
  if (controlCharRegex.test(sanitizedValue)) {
    errors.push(`${fieldName} contains invalid control characters`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue
  };
}

/**
 * CSV field validation with injection prevention
 */
export function validateCSVField(value: string, fieldName: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value || typeof value !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' };
  }

  let sanitizedValue = value.trim();

  // CSV injection prevention
  for (const pattern of CSV_INJECTION_PATTERNS) {
    if (pattern.test(sanitizedValue)) {
      errors.push(`${fieldName} starts with potentially dangerous characters (CSV injection prevention)`);
      // Prefix with single quote to neutralize formula injection
      sanitizedValue = `'${sanitizedValue}`;
      warnings.push(`${fieldName} was prefixed with quote for security`);
      break;
    }
  }

  // Length validation
  if (sanitizedValue.length > SECURITY_LIMITS.MAX_FIELD_LENGTH) {
    errors.push(`${fieldName} exceeds maximum length of ${SECURITY_LIMITS.MAX_FIELD_LENGTH} characters`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue
  };
}

/**
 * Comprehensive contact validation schema
 */
export const CONTACT_VALIDATION_SCHEMA: ContactValidationSchema = {
  first_name: {
    required: true,
    minLength: 1,
    maxLength: SECURITY_LIMITS.MAX_NAME_LENGTH,
    pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
    sanitize: true
  },
  last_name: {
    required: true,
    minLength: 1,
    maxLength: SECURITY_LIMITS.MAX_NAME_LENGTH,
    pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
    sanitize: true
  },
  email: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_EMAIL_LENGTH,
    customValidator: (value: string): ValidationResult => {
      const isValid = validateEmail(value);
      return {
        isValid,
        errors: isValid ? [] : ['Invalid email format'],
        warnings: [],
        sanitizedValue: value
      };
    }
  },
  phone: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_PHONE_LENGTH,
    customValidator: (value: string): ValidationResult => {
      const phoneResult = validateAndFormatPhone(value);
      return {
        isValid: phoneResult.isValid,
        errors: phoneResult.isValid ? [] : ['Invalid phone format'],
        warnings: [],
        sanitizedValue: phoneResult.sanitizedValue || value
      };
    }
  },
  company: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_COMPANY_LENGTH,
    sanitize: true
  },
  job_title: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_JOB_TITLE_LENGTH,
    sanitize: true
  },
  notes: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_TEXT_LENGTH,
    allowHtml: false,
    sanitize: true
  },
  linkedin: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'LinkedIn URL')
  },
  twitter: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Twitter URL')
  },
  website: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Website URL')
  }
};

/**
 * Validate a complete contact object
 */
export function validateContact(contactData: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedContact: any = {};

  if (!contactData || typeof contactData !== 'object') {
    return { isValid: false, errors: ['Contact data must be an object'], warnings: [] };
  }

  // Validate each field according to schema
  for (const [fieldName, config] of Object.entries(CONTACT_VALIDATION_SCHEMA)) {
    const value = contactData[fieldName];
    
    let fieldResult: ValidationResult;
    
    if (config && config.customValidator) {
      fieldResult = config.customValidator(value);
    } else if (config) {
      fieldResult = validateTextField(value, fieldName, config);
    } else {
      // Skip validation for undefined config
      continue;
    }

    errors.push(...fieldResult.errors);
    warnings.push(...fieldResult.warnings);
    
    if (fieldResult.sanitizedValue !== undefined) {
      sanitizedContact[fieldName] = fieldResult.sanitizedValue;
    }
  }

  // Additional contact-level validations
  if (!contactData.first_name && !contactData.last_name && !contactData.email) {
    errors.push('Contact must have at least first name, last name, or email');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedContact
  };
}

/**
 * Validate CSV import data
 */
export function validateCSVData(csvData: any[]): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedData: any[] = [];

  if (!Array.isArray(csvData)) {
    return { isValid: false, errors: ['CSV data must be an array'], warnings: [] };
  }

  if (csvData.length === 0) {
    return { isValid: false, errors: ['CSV data is empty'], warnings: [] };
  }

  // Security limit on number of records
  const MAX_CSV_RECORDS = 10000;
  if (csvData.length > MAX_CSV_RECORDS) {
    errors.push(`CSV contains too many records (${csvData.length}). Maximum allowed: ${MAX_CSV_RECORDS}`);
  }

  for (let i = 0; i < Math.min(csvData.length, MAX_CSV_RECORDS); i++) {
    const record = csvData[i];
    const recordErrors: string[] = [];
    const recordWarnings: string[] = [];
    const sanitizedRecord: any = {};

    if (!record || typeof record !== 'object') {
      recordErrors.push(`Row ${i + 1}: Invalid record format`);
      continue;
    }

    // Validate each field in the record
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === 'string') {
        const csvFieldResult = validateCSVField(value, `Row ${i + 1}, ${key}`);
        recordErrors.push(...csvFieldResult.errors);
        recordWarnings.push(...csvFieldResult.warnings);
        sanitizedRecord[key] = csvFieldResult.sanitizedValue;
      } else {
        sanitizedRecord[key] = value;
      }
    }

    // Validate as contact if it has contact-like fields
    if (record.first_name || record.last_name || record.email || record.name) {
      const contactResult = validateContact(sanitizedRecord);
      recordErrors.push(...contactResult.errors.map(e => `Row ${i + 1}: ${e}`));
      recordWarnings.push(...contactResult.warnings.map(w => `Row ${i + 1}: ${w}`));
    }

    if (recordErrors.length === 0) {
      sanitizedData.push(sanitizedRecord);
    }

    errors.push(...recordErrors);
    warnings.push(...recordWarnings);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedData
  };
}

/**
 * File upload validation
 */
export function validateFileUpload(
  file: File | { name: string; size: number; type: string }
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!file) {
    return { isValid: false, errors: ['No file provided'], warnings: [] };
  }

  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
  const ALLOWED_EXTENSIONS = ['.csv', '.vcf', '.vcard', '.json'];
  const ALLOWED_MIME_TYPES = [
    'text/csv',
    'text/vcard',
    'text/x-vcard',
    'application/json',
    'text/plain'
  ];

  // File size validation
  if (file.size > MAX_FILE_SIZE) {
    errors.push(`File size (${Math.round(file.size / 1024 / 1024)}MB) exceeds maximum allowed size (10MB)`);
  }

  // File extension validation
  const fileExtension = file.name.toLowerCase().substring(file.name.lastIndexOf('.'));
  if (!ALLOWED_EXTENSIONS.includes(fileExtension)) {
    errors.push(`File type '${fileExtension}' is not allowed. Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}`);
  }

  // MIME type validation
  if (file.type && !ALLOWED_MIME_TYPES.includes(file.type)) {
    warnings.push(`MIME type '${file.type}' is not in the preferred list`);
  }

  // Filename security check
  const dangerousFilenamePatterns = [
    /\.\./,           // Directory traversal
    /[<>:"\\|?*]/,    // Windows reserved characters
    /^\./,            // Hidden files
    /\.(exe|bat|cmd|com|pif|scr|vbs|js)$/i // Executable extensions
  ];

  for (const pattern of dangerousFilenamePatterns) {
    if (pattern.test(file.name)) {
      errors.push('Filename contains potentially dangerous characters or patterns');
      break;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Utility function to log validation results
 */
export function logValidationResult(result: ValidationResult, context: string): void {
  if (!result.isValid && result.errors.length > 0) {
    logger.warn(`Validation failed for ${context}:`, {
      errors: result.errors,
      warnings: result.warnings
    });
  }
  
  if (result.warnings.length > 0) {
    logger.info(`Validation warnings for ${context}:`, {
      warnings: result.warnings
    });
  }
}

export function validatePhoneNumber(phone: string): boolean {
  if (!phone || typeof phone !== 'string') return false;
  
  // Remove all non-digit characters for validation
  const digitsOnly = phone.replace(/\D/g, '');
  
  // Check for reasonable phone number length (7-15 digits)
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

export function sanitizeInput(input: string): string {
  if (!input || typeof input !== 'string') return '';
  
  // Remove control characters (but allow common whitespace) using string constructor
  const controlCharRegex = new RegExp('[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', 'g');
  const cleaned = input.replace(controlCharRegex, '');
  
  return cleaned.trim();
}

export function sanitizeFileName(fileName: string): string {
  if (!fileName || typeof fileName !== 'string') return '';
  
  // Remove or replace problematic characters
  const controlCharRegex = new RegExp('[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', 'g');
  const cleaned = fileName
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(controlCharRegex, '')  // Remove control chars using RegExp constructor
    .replace(/\s+/g, '_')  // Replace spaces with underscores
    .substring(0, 255);  // Limit length
  
  return cleaned || 'untitled';
}

export function validateSQLInput(input: string): boolean {
  if (!input || typeof input !== 'string') return false;
  
  // Check for potential SQL injection patterns
  const sqlInjectionPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION)\b)/i,
    /(--|\/\*|\*\/)/,
    /[';]/
  ];
  
  return !sqlInjectionPatterns.some(pattern => pattern.test(input));
} 