// SPDX-License-Identifier: EUPL-1.2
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
 * - Rate limiting integration
 * - Enhanced security logging
 */

// Conditional DOMPurify import for browser environment only
interface DOMPurifyAPI {
  sanitize(source: string | Node, config?: unknown): string;
}

let DOMPurify: DOMPurifyAPI | null = null;
try {
  // Only import DOMPurify in browser environment
  if (typeof window !== 'undefined') {
    DOMPurify = require('dompurify') as DOMPurifyAPI;
  }
} catch (error) {
  // DOMPurify not available in Node.js environment, use fallback
}

import { logger } from './logger';
import { sanitizeContactForLog } from './piiSanitizer';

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
const SECURITY_LIMITS = {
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

// Dangerous patterns for CSV injection prevention
const CSV_INJECTION_PATTERNS = [
  /^[=@+-]/, // Starts with formula characters
  new RegExp('[\x00-\x1F]'), // Control characters (0-31)
  new RegExp('[\x7F-\x9F]'), // Extended control characters (127-159)
];

// Common XSS patterns (enhanced)
const XSS_PATTERNS = [
  /<script/i,
  /javascript:/i,
  /on\w+\s*=/i,
  /<iframe/i,
  /<object/i,
  /<embed/i,
  /<link/i,
  /<meta/i,
  /<style/i,
  /<svg/i,
  /<form/i,
  /data:/i,
  /vbscript:/i,
  /livescript:/i,
  /mocha:/i,
  /base64/i,
  /<!\[CDATA\[/i,
  /<!--/i,
  /<\?php/i,
  /<\?xml/i,
];

// Dangerous file extensions
const DANGEROUS_EXTENSIONS = [
  'exe',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'jar',
  'js',
  'jse',
  'vbs',
  'vbe',
  'ws',
  'wsf',
  'wsc',
  'wsh',
  'ps1',
  'ps1xml',
  'ps2',
  'ps2xml',
  'psc1',
  'psc2',
  'msh',
  'msh1',
  'msh2',
  'mshxml',
  'msh1xml',
  'msh2xml',
  'asp',
  'aspx',
  'php',
  'jsp',
  'jspx',
  'py',
  'rb',
  'pl',
  'sh',
  'bash',
  'zsh',
  'fish',
  'csh',
  'ksh',
];

// Allowed file extensions for uploads
const ALLOWED_EXTENSIONS = [
  'csv',
  'vcf',
  'vcard',
  'json',
  'txt',
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'bmp',
  'tiff',
  'svg',
  'webp',
];

// Allowed MIME types
const ALLOWED_MIME_TYPES = [
  'text/csv',
  'text/plain',
  'text/vcard',
  'text/x-vcard',
  'application/json',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'image/svg+xml',
  'image/webp',
];

/**
 * Enhanced file upload validation with comprehensive security checks
 */
export function validateFileUpload(
  file: File | { name: string; size: number; type?: string }
): FileValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!file) {
    return { isValid: false, errors: ['No file provided'], warnings: [] };
  }

  const fileName = file.name || '';
  const fileSize = file.size || 0;
  const mimeType = ('type' in file ? file.type : '') || '';

  // Extract file extension
  const extensionMatch = fileName.match(/\.([^.]+)$/);
  const extension = extensionMatch ? extensionMatch[1].toLowerCase() : '';

  // File name validation
  if (!fileName || fileName.trim().length === 0) {
    errors.push('File name is required');
  }

  if (fileName.length > SECURITY_LIMITS.MAX_FILENAME_LENGTH) {
    errors.push(
      `File name exceeds maximum length of ${SECURITY_LIMITS.MAX_FILENAME_LENGTH} characters`
    );
  }

  // Check for dangerous filename patterns
  if (/[<>:"|?*\x00-\x1f\x7f-\x9f]/.test(fileName)) {
    errors.push('File name contains invalid characters');
  }

  if (/\.\.|\/|\\/.test(fileName)) {
    errors.push('File name contains directory traversal patterns');
  }

  // File size validation
  if (fileSize === 0) {
    errors.push('File is empty');
  }

  if (fileSize > SECURITY_LIMITS.MAX_FILE_SIZE) {
    errors.push(
      `File size (${Math.round(fileSize / 1024 / 1024)}MB) exceeds maximum allowed size of ${SECURITY_LIMITS.MAX_FILE_SIZE / 1024 / 1024}MB`
    );
  }

  // Extension validation
  if (!extension) {
    errors.push('File must have an extension');
  } else {
    if (DANGEROUS_EXTENSIONS.includes(extension)) {
      errors.push(
        `File extension '${extension}' is not allowed for security reasons`
      );
    }

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      errors.push(
        `File extension '${extension}' is not supported. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`
      );
    }
  }

  // MIME type validation
  if (mimeType && !ALLOWED_MIME_TYPES.includes(mimeType)) {
    warnings.push(`MIME type '${mimeType}' may not be supported`);
  }

  // Additional security checks
  const isSecure =
    !DANGEROUS_EXTENSIONS.includes(extension) &&
    ALLOWED_EXTENSIONS.includes(extension) &&
    fileSize > 0 &&
    fileSize <= SECURITY_LIMITS.MAX_FILE_SIZE &&
    !/[<>:"|?*\x00-\x1f\x7f-\x9f]/.test(fileName);

  const fileInfo = {
    name: fileName,
    size: fileSize,
    type: mimeType,
    extension: extension,
    isSecure: isSecure,
  };

  // Log security validation
  logger.info('File upload validation completed', {
    fileName: fileName,
    fileSize: fileSize,
    extension: extension,
    mimeType: mimeType,
    isSecure: isSecure,
    errorsCount: errors.length,
    warningsCount: warnings.length,
  });

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    fileInfo,
    sanitizedValue: isSecure ? fileInfo : null,
  };
}

/**
 * Enhanced XSS detection with additional patterns
 */
function detectXSSPatterns(value: string): string[] {
  const detectedPatterns: string[] = [];

  for (const pattern of XSS_PATTERNS) {
    if (pattern.test(value)) {
      detectedPatterns.push(pattern.source);
    }
  }

  // Check for encoded payloads
  try {
    const decoded = decodeURIComponent(value);
    if (decoded !== value) {
      for (const pattern of XSS_PATTERNS) {
        if (pattern.test(decoded)) {
          detectedPatterns.push(`encoded:${pattern.source}`);
        }
      }
    }
  } catch {
    // Invalid URI encoding, potential attack
    detectedPatterns.push('invalid-encoding');
  }

  // Check for common payload keywords
  const payloadKeywords = [
    'alert',
    'prompt',
    'confirm',
    'eval',
    'expression',
    'constructor',
  ];
  for (const keyword of payloadKeywords) {
    if (value.toLowerCase().includes(keyword)) {
      detectedPatterns.push(`keyword:${keyword}`);
    }
  }

  return detectedPatterns;
}

/**
 * Comprehensive email validation with security checks
 */
export function validateEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;

  const trimmedEmail = email.trim();

  // Length check
  if (trimmedEmail.length > SECURITY_LIMITS.MAX_EMAIL_LENGTH) return false;

  // Basic format validation - more permissive regex
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmedEmail)) return false;

  // Security checks
  const xssPatterns = detectXSSPatterns(trimmedEmail);
  if (xssPatterns.length > 0) {
    logger.warn('XSS patterns detected in email', {
      email: trimmedEmail,
      patterns: xssPatterns,
    });
    return false;
  }

  // Check for consecutive dots
  if (trimmedEmail.includes('..')) return false;

  // Check for dangerous domains (basic check)
  const dangerousDomains = ['localhost', '127.0.0.1', '0.0.0.0'];
  const domain = trimmedEmail.split('@')[1]?.toLowerCase();
  if (domain && dangerousDomains.includes(domain)) {
    return false;
  }

  return true;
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
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Format phone number to international standard (E.164 format)
 * Attempts to add country code if missing
 */
export function formatPhoneNumber(
  phone: string,
  defaultCountryCode: string = '+1'
): string {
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
export function validateAndFormatPhone(
  phone: string,
  defaultCountryCode: string = '+1'
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!phone || typeof phone !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' }; // Phone is optional
  }

  const trimmedPhone = phone.trim();

  // Length validation
  if (trimmedPhone.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    errors.push(
      `Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`
    );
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
      errors.push(
        'Invalid phone number format. Use international format (+1234567890)'
      );
    }

    // Add warning if country code was auto-detected or added
    if (detectedCountryCode && detectedCountryCode !== defaultCountryCode) {
      warnings.push(`Auto-detected country code: ${detectedCountryCode}`);
    } else if (
      !trimmedPhone.startsWith('+') &&
      !trimmedPhone.startsWith('00')
    ) {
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
    sanitizedValue: formattedPhone,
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
 * Enhanced URL validation with security checks
 */
export function validateURL(
  url: string,
  fieldName: string = 'URL'
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!url || typeof url !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' }; // URL is optional
  }

  const trimmedUrl = url.trim();

  // Length validation
  if (trimmedUrl.length > SECURITY_LIMITS.MAX_URL_LENGTH) {
    errors.push(
      `${fieldName} exceeds maximum length of ${SECURITY_LIMITS.MAX_URL_LENGTH} characters`
    );
  }

  try {
    const urlObj = new URL(trimmedUrl);

    // Protocol validation
    if (!['http:', 'https:'].includes(urlObj.protocol)) {
      errors.push(`${fieldName} must use HTTP or HTTPS protocol`);
    }

    // Check for dangerous protocols
    const dangerousProtocols = [
      'javascript:',
      'data:',
      'vbscript:',
      'file:',
      'ftp:',
    ];
    if (dangerousProtocols.includes(urlObj.protocol)) {
      errors.push(
        `${fieldName} protocol '${urlObj.protocol}' is not allowed for security reasons`
      );
    }

    // XSS pattern detection
    const xssPatterns = detectXSSPatterns(trimmedUrl);
    if (xssPatterns.length > 0) {
      errors.push(`${fieldName} contains potentially dangerous content`);
      logger.warn('XSS patterns detected in URL', {
        url: trimmedUrl,
        patterns: xssPatterns,
      });
    }

    // Check for localhost and internal IPs
    const hostname = urlObj.hostname.toLowerCase();
    if (
      ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(hostname) ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      hostname.match(/^172\.(1[6-9]|2[0-9]|3[0-1])\./)
    ) {
      warnings.push(`${fieldName} points to a local/internal address`);
    }
  } catch (urlError) {
    errors.push(`${fieldName} format is invalid`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: trimmedUrl,
  };
}

/**
 * Enhanced text field validation with comprehensive XSS protection
 */
export function validateTextField(
  value: string,
  fieldName: string,
  config: FieldConfig = {}
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value && config.required) {
    return {
      isValid: false,
      errors: [`${fieldName} is required`],
      warnings: [],
    };
  }

  if (!value || typeof value !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' };
  }

  let sanitizedValue = value.trim();

  // Length validation
  const maxLength = config.maxLength || SECURITY_LIMITS.MAX_FIELD_LENGTH;
  if (sanitizedValue.length > maxLength) {
    errors.push(
      `${fieldName} exceeds maximum length of ${maxLength} characters`
    );
  }

  const minLength = config.minLength || 0;
  if (config.required && sanitizedValue.length < minLength) {
    errors.push(`${fieldName} must be at least ${minLength} characters`);
  }

  // Pattern validation
  if (config.pattern && !config.pattern.test(sanitizedValue)) {
    errors.push(`${fieldName} format is invalid`);
  }

  // Enhanced XSS protection
  if (!config.allowHtml) {
    const xssPatterns = detectXSSPatterns(sanitizedValue);
    if (xssPatterns.length > 0) {
      errors.push(`${fieldName} contains potentially dangerous content`);
      logger.warn('XSS patterns detected in text field', {
        fieldName,
        patterns: xssPatterns,
        originalLength: value.length,
      });
    }

    // Sanitize if requested
    if (config.sanitize) {
      if (DOMPurify) {
        sanitizedValue = DOMPurify.sanitize(sanitizedValue, {
          ALLOWED_TAGS: [],
          ALLOWED_ATTR: [],
          STRIP_COMMENTS: true,
          STRIP_CDATA: true,
        });
      } else {
        // Enhanced fallback sanitization without DOMPurify (for Node.js environment)
        sanitizedValue = sanitizedValue
          .replace(/[<>]/g, '') // Remove basic HTML characters
          .replace(/javascript:/gi, '') // Remove javascript: protocol
          .replace(/on\w+=/gi, '') // Remove event handlers
          .replace(/data:/gi, '') // Remove data: protocol
          .replace(/vbscript:/gi, '') // Remove vbscript: protocol
          .replace(/<!--.*?-->/g, '') // Remove HTML comments
          .replace(/<!\[CDATA\[.*?\]\]>/g, ''); // Remove CDATA sections
      }

      if (sanitizedValue !== value.trim()) {
        warnings.push(`${fieldName} was sanitized for security`);
      }
    }
  }

  // Check for control characters
  const controlCharRegex = new RegExp(
    '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]',
    'g'
  );
  if (controlCharRegex.test(sanitizedValue)) {
    errors.push(`${fieldName} contains invalid control characters`);
    if (config.sanitize) {
      sanitizedValue = sanitizedValue.replace(controlCharRegex, '');
      warnings.push(`${fieldName} had control characters removed`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue,
  };
}

/**
 * Enhanced CSV field validation with injection prevention
 */
export function validateCSVField(
  value: string,
  fieldName: string
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value || typeof value !== 'string') {
    return { isValid: true, errors: [], warnings: [], sanitizedValue: '' };
  }

  let sanitizedValue = value.trim();

  // CSV injection prevention
  for (const pattern of CSV_INJECTION_PATTERNS) {
    if (pattern.test(sanitizedValue)) {
      errors.push(
        `${fieldName} starts with potentially dangerous characters (CSV injection prevention)`
      );
      // Prefix with single quote to neutralize formula injection
      sanitizedValue = `'${sanitizedValue}`;
      warnings.push(`${fieldName} was prefixed with quote for security`);
      break;
    }
  }

  // Length validation
  if (sanitizedValue.length > SECURITY_LIMITS.MAX_FIELD_LENGTH) {
    errors.push(
      `${fieldName} exceeds maximum length of ${SECURITY_LIMITS.MAX_FIELD_LENGTH} characters`
    );
  }

  // Additional XSS checks for CSV content
  const xssPatterns = detectXSSPatterns(sanitizedValue);
  if (xssPatterns.length > 0) {
    warnings.push(
      `${fieldName} contains patterns that may be filtered for security`
    );
    logger.warn('Potential XSS patterns in CSV field', {
      fieldName,
      patterns: xssPatterns,
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue,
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
    sanitize: true,
  },
  last_name: {
    required: true,
    minLength: 1,
    maxLength: SECURITY_LIMITS.MAX_NAME_LENGTH,
    pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
    sanitize: true,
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
        sanitizedValue: value,
      };
    },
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
        sanitizedValue: phoneResult.sanitizedValue || value,
      };
    },
  },
  company: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_COMPANY_LENGTH,
    sanitize: true,
  },
  job_title: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_JOB_TITLE_LENGTH,
    sanitize: true,
  },
  notes: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_TEXT_LENGTH,
    allowHtml: false,
    sanitize: true,
  },
  linkedin: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'LinkedIn URL'),
  },
  twitter: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Twitter URL'),
  },
  website: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Website URL'),
  },
};

/**
 * Validate a complete contact object
 */
export function validateContact(contactData: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedContact: any = {};

  if (!contactData || typeof contactData !== 'object') {
    return {
      isValid: false,
      errors: ['Contact data must be an object'],
      warnings: [],
    };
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
    sanitizedValue: sanitizedContact,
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
    return {
      isValid: false,
      errors: ['CSV data must be an array'],
      warnings: [],
    };
  }

  if (csvData.length === 0) {
    return { isValid: false, errors: ['CSV data is empty'], warnings: [] };
  }

  // Security limit on number of records
  const MAX_CSV_RECORDS = 10000;
  if (csvData.length > MAX_CSV_RECORDS) {
    errors.push(
      `CSV contains too many records (${csvData.length}). Maximum allowed: ${MAX_CSV_RECORDS}`
    );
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
      recordErrors.push(
        ...contactResult.errors.map((e) => `Row ${i + 1}: ${e}`)
      );
      recordWarnings.push(
        ...contactResult.warnings.map((w) => `Row ${i + 1}: ${w}`)
      );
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
    sanitizedValue: sanitizedData,
  };
}

/**
 * Utility function to log validation results
 */
export function logValidationResult(
  result: ValidationResult,
  context: string
): void {
  if (!result.isValid && result.errors.length > 0) {
    logger.warn(`Validation failed for ${context}:`, {
      errors: result.errors,
      warnings: result.warnings,
    });
  }

  if (result.warnings.length > 0) {
    logger.info(`Validation warnings for ${context}:`, {
      warnings: result.warnings,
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
    .replace(controlCharRegex, '') // Remove control chars using RegExp constructor
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .substring(0, 255); // Limit length

  return cleaned || 'untitled';
}

export function validateSQLInput(input: string): boolean {
  if (!input || typeof input !== 'string') return false;

  // Check for potential SQL injection patterns
  const sqlInjectionPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION)\b)/i,
    /(--|\/\*|\*\/)/,
    /[';]/,
  ];

  return !sqlInjectionPatterns.some((pattern) => pattern.test(input));
}

/**
 * Comprehensive input validation with security checks
 * Validates input against XSS, injection attacks, and other security threats
 */
export function validateInput(
  value: string,
  options: {
    allowHtml?: boolean;
    strictCharacters?: boolean;
    decodeBeforeValidation?: boolean;
    maxLength?: number;
  } = {}
): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value || typeof value !== 'string') {
    errors.push('Input value is required and must be a string');
    return { isValid: false, errors, warnings };
  }

  let processedValue = value;

  // Decode if requested (for handling encoded attacks)
  if (options.decodeBeforeValidation) {
    try {
      processedValue = decodeURIComponent(processedValue);
      processedValue = processedValue.replace(/&#(\d+);/g, (match, dec) =>
        String.fromCharCode(dec)
      );
      processedValue = processedValue.replace(
        /&#x([0-9a-f]+);/gi,
        (match, hex) => String.fromCharCode(parseInt(hex, 16))
      );
    } catch (decodeError) {
      warnings.push('Unable to decode input for validation');
    }
  }

  // Length validation
  if (options.maxLength && processedValue.length > options.maxLength) {
    errors.push(
      `Input exceeds maximum length of ${options.maxLength} characters`
    );
  }

  // XSS detection
  if (!options.allowHtml) {
    const xssPatterns = [
      /<script[\s\S]*?>[\s\S]*?<\/script>/gi,
      /<iframe[\s\S]*?>/gi,
      /<object[\s\S]*?>/gi,
      /<embed[\s\S]*?>/gi,
      /<link[\s\S]*?>/gi,
      /<meta[\s\S]*?>/gi,
      /javascript:/gi,
      /vbscript:/gi,
      /on\w+\s*=/gi,
      /<svg[\s\S]*?onload[\s\S]*?>/gi,
      /<img[\s\S]*?onerror[\s\S]*?>/gi,
    ];

    if (xssPatterns.some((pattern) => pattern.test(processedValue))) {
      errors.push(
        'Input contains potentially dangerous HTML or script content'
      );
    }
  }

  // Strict character validation
  if (options.strictCharacters) {
    if (/[\x00-\x1f\x7f-\x9f\ufeff\u200b\u202e]/.test(processedValue)) {
      errors.push('Input contains suspicious or invalid characters');
    }
  }

  // SQL injection basic detection
  if (
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION)\b.*['";])|(['";].*\b(OR|AND)\b.*['";])/i.test(
      processedValue
    )
  ) {
    errors.push('Input contains potentially dangerous SQL patterns');
  }

  const sanitizedValue = options.allowHtml
    ? sanitizeHtml(processedValue)
    : sanitizeInput(processedValue);

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue,
  };
}

/**
 * HTML sanitization function
 * Removes dangerous HTML elements while preserving safe ones
 */
export function sanitizeHtml(html: string): string {
  if (!html || typeof html !== 'string') {
    return '';
  }

  // If DOMPurify is available (browser environment), use it
  if (DOMPurify) {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [
        'p',
        'br',
        'strong',
        'em',
        'u',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'ul',
        'ol',
        'li',
      ],
      ALLOWED_ATTR: ['class', 'id'],
      ALLOW_DATA_ATTR: false,
    });
  }

  // Fallback sanitization for server-side
  return (
    html
      // Remove script tags and content
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      // Remove dangerous tags
      .replace(
        /<(iframe|object|embed|link|meta|style|form|input|button|textarea|select)[\s\S]*?>/gi,
        ''
      )
      // Remove event handlers
      .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
      // Remove javascript: and vbscript: protocols
      .replace(/(href|src)\s*=\s*["'](javascript|vbscript):[^"']*["']/gi, '')
      // Remove data: URIs that could contain scripts
      .replace(/(href|src)\s*=\s*["']data:[^"']*["']/gi, '')
      // Clean up any remaining dangerous patterns
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  );
}

/**
 * CSV injection prevention
 * Detects and prevents formula injection attacks in CSV fields
 */
export function preventCsvInjection(
  value: string,
  options: { sanitize?: boolean } = {}
): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!value || typeof value !== 'string') {
    return { isValid: true, errors, warnings, sanitizedValue: value };
  }

  // CSV injection patterns (formula starters)
  const csvInjectionPatterns = [
    /^[=+\-@]/, // Starts with =, +, -, or @
    /^(\t|\n|\r)*[=+\-@]/, // Starts with whitespace then formula
  ];

  // Advanced formula patterns
  const formulaPatterns = [
    /=.*cmd\|/gi,
    /=.*HYPERLINK/gi,
    /=.*IMPORTXML/gi,
    /=.*SUM.*cmd/gi,
    /\+.*cmd\|/gi,
    /-.*cmd\|/gi,
    /@.*SUM/gi,
  ];

  const isInjectionAttempt =
    csvInjectionPatterns.some((pattern) => pattern.test(value)) ||
    formulaPatterns.some((pattern) => pattern.test(value));

  if (isInjectionAttempt) {
    errors.push(
      'Input contains potentially dangerous CSV formula injection patterns'
    );

    if (options.sanitize) {
      // Prefix with single quote to neutralize formula
      const sanitizedValue = `'${value}`;
      warnings.push(
        'Input was prefixed with quote to prevent formula injection'
      );
      return { isValid: false, errors, warnings, sanitizedValue };
    }
  }

  return {
    isValid: !isInjectionAttempt,
    errors,
    warnings,
    sanitizedValue: value,
  };
}

/**
 * URL validation with security checks
 * Validates URLs and checks for dangerous protocols and patterns
 */
export function validateUrl(url: string): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!url || typeof url !== 'string') {
    errors.push('URL is required and must be a string');
    return { isValid: false, errors, warnings };
  }

  const trimmedUrl = url.trim();

  // Check for dangerous protocols
  const dangerousProtocols = [
    /^javascript:/i,
    /^vbscript:/i,
    /^data:/i,
    /^file:/i,
    /^ftp:/i,
  ];

  if (dangerousProtocols.some((pattern) => pattern.test(trimmedUrl))) {
    errors.push('URL uses a potentially dangerous protocol');
  }

  // Check for XSS attempts in URL
  if (/<[\s\S]*?script[\s\S]*?>/i.test(trimmedUrl)) {
    errors.push('URL contains potentially dangerous script content');
  }

  // Check for open redirect patterns
  if (/@/.test(trimmedUrl) && !/^https?:\/\/[^@\/]+@[^@\/]+/.test(trimmedUrl)) {
    warnings.push('URL may contain open redirect patterns');
  }

  // Basic URL format validation
  try {
    const urlObj = new URL(trimmedUrl);

    // Only allow safe protocols
    if (!['http:', 'https:'].includes(urlObj.protocol)) {
      errors.push('Only HTTP and HTTPS protocols are allowed');
    }

    // Check for suspicious patterns in hostname
    if (/[<>'"\\]/.test(urlObj.hostname)) {
      errors.push('URL hostname contains potentially dangerous characters');
    }
  } catch (parseError) {
    errors.push('Invalid URL format');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: trimmedUrl,
  };
}

/**
 * Enhanced email validation with detailed error reporting
 * Returns ValidationResult instead of boolean for comprehensive testing
 */
export function validateEmailEnhanced(email: string): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!email || typeof email !== 'string') {
    errors.push('Email is required and must be a string');
    return { isValid: false, errors, warnings };
  }

  const trimmedEmail = email.trim().toLowerCase();

  // Length validation
  if (trimmedEmail.length > SECURITY_LIMITS.MAX_EMAIL_LENGTH) {
    errors.push(
      `Email exceeds maximum length of ${SECURITY_LIMITS.MAX_EMAIL_LENGTH} characters`
    );
  }

  // Basic format validation
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(trimmedEmail)) {
    errors.push('Invalid email format');
  }

  // Security checks - XSS detection
  if (
    /<[\s\S]*?script[\s\S]*?>/i.test(trimmedEmail) ||
    /javascript:/i.test(trimmedEmail) ||
    /vbscript:/i.test(trimmedEmail) ||
    /on\w+\s*=/i.test(trimmedEmail)
  ) {
    errors.push('Email contains potentially dangerous content');
  }

  // SQL injection detection in email
  if (
    /['";]|(\b(OR|AND)\b.*['";])|(\b(SELECT|INSERT|UPDATE|DELETE|DROP)\b)/i.test(
      trimmedEmail
    )
  ) {
    errors.push('Email contains potentially dangerous SQL patterns');
  }

  // LDAP injection detection
  if (/[()&|=*]/.test(trimmedEmail)) {
    warnings.push(
      'Email contains characters that could be used in LDAP injection attempts'
    );
  }

  // Check for consecutive dots (not allowed in email)
  if (/\.{2,}/.test(trimmedEmail)) {
    errors.push('Email cannot contain consecutive dots');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: trimmedEmail,
  };
}

/**
 * Enhanced phone validation with detailed error reporting
 * Returns ValidationResult instead of boolean for comprehensive testing
 */
export function validatePhoneEnhanced(phone: string): ValidationResult<string> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!phone || typeof phone !== 'string') {
    errors.push('Phone number is required and must be a string');
    return { isValid: false, errors, warnings };
  }

  const trimmedPhone = phone.trim();

  // Length validation
  if (trimmedPhone.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    errors.push(
      `Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`
    );
  }

  // Security checks - XSS and script injection
  if (
    /<[\s\S]*?script[\s\S]*?>/i.test(trimmedPhone) ||
    /javascript:/i.test(trimmedPhone) ||
    /vbscript:/i.test(trimmedPhone) ||
    /on\w+\s*=/i.test(trimmedPhone)
  ) {
    errors.push('Phone number contains potentially dangerous content');
  }

  // SQL injection detection
  if (
    /['";]|(\b(OR|AND)\b.*['";])|(\b(SELECT|INSERT|UPDATE|DELETE|DROP)\b)/i.test(
      trimmedPhone
    )
  ) {
    errors.push('Phone number contains potentially dangerous SQL patterns');
  }

  // Basic phone format validation
  const phoneRegex =
    /^[\+]?[1-9]\d{0,3}[-.\s]?\(?\d{1,4}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,9}$/;
  if (!phoneRegex.test(trimmedPhone.replace(/\s/g, ''))) {
    errors.push('Invalid phone number format');
  }

  // Clean up phone number for sanitized value
  const cleanPhone = trimmedPhone.replace(/[^\d\+\-\(\)\s\.]/g, '');

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: cleanPhone,
  };
}
