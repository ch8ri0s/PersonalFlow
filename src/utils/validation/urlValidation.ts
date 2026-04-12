// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable no-useless-escape -- regex escapes needed for URL pattern matching */
/**
 * URL validation functions
 */

import { logger } from '../logger';
import type { ValidationResult } from './types';
import { SECURITY_LIMITS } from './types';
import { detectXSSPatterns } from './sanitization';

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
  } catch (_urlError) {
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
  } catch (_parseError) {
    errors.push('Invalid URL format');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: trimmedUrl,
  };
}
