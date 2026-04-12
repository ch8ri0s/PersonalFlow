// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable no-control-regex, complexity, sonarjs/cognitive-complexity -- security validation with many field checks */
/**
 * Text field validation functions
 */

import { logger } from '../logger';
import type { ValidationResult, FieldConfig } from './types';
import { SECURITY_LIMITS } from './types';
import {
  detectXSSPatterns,
  sanitizeInput,
  sanitizeHtml,
  CSV_INJECTION_PATTERNS,
  DOMPurify,
} from './sanitization';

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
      processedValue = processedValue.replace(/&#(\d+);/g, (_match, dec) =>
        String.fromCharCode(dec)
      );
      processedValue = processedValue.replace(
        /&#x([0-9a-f]+);/gi,
        (_match, hex) => String.fromCharCode(parseInt(hex, 16))
      );
    } catch (_decodeError) {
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
