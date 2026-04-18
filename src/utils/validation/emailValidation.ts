// SPDX-License-Identifier: EUPL-1.2
/**
 * Email validation functions
 */

import { logger } from '../logger';
import type { ValidationResult } from './types';
import { SECURITY_LIMITS } from './types';
import { detectXSSPatterns } from './sanitization';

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
