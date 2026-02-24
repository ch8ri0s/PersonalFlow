// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation helper utilities
 * Contains common validation functions for URLs, UUIDs, phones, and text sanitization
 */

import { isValidEmail as schemaIsValidEmail } from '../schemas/ContactValidationSchemas';

/**
 * Check if a value is valid email format
 */
export function isValidEmail(email: string): boolean {
  return schemaIsValidEmail(email);
}

/**
 * Check if a URL is valid
 */
export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    // Try adding protocol
    try {
      new URL(`https://${url}`);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Extract domain from URL
 */
export function extractDomain(url: string): string | null {
  try {
    const urlObj = new URL(url.includes('://') ? url : `https://${url}`);
    return urlObj.hostname.replace('www.', '');
  } catch {
    return null;
  }
}

/**
 * Check if a value is valid UUID format
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Check if a value is valid phone format
 */
export function isValidPhone(phone: string): boolean {
  // Clean phone number
  const cleaned = phone.replace(/[\s\-()]/g, '');
  // Phone should have at least 7 digits and at most 15 (E.164 max)
  const phoneRegex = /^\+?\d{7,15}$/;
  return phoneRegex.test(cleaned);
}

/**
 * Sanitize text to remove HTML tags and SQL injection attempts
 */
export function sanitizeText(text: string): string {
  if (!text) return text;

  // Remove script tags and their content first
  let sanitized = text.replace(
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    ''
  );

  // Remove all other HTML tags (preserving text content)
  sanitized = sanitized.replace(/<[^>]*>/g, '');

  // Remove SQL injection patterns (quotes, semicolons) but preserve the text
  sanitized = sanitized.replace(/[";']/g, '');

  return sanitized.trim();
}

/**
 * Sanitize object properties recursively
 */
export function sanitizeProperties(properties: any): any {
  if (!properties || typeof properties !== 'object') {
    return properties;
  }

  const sanitized: any = {};

  for (const [key, value] of Object.entries(properties)) {
    // Sanitize key
    const sanitizedKey = sanitizeText(key);

    // Sanitize value
    if (typeof value === 'string') {
      sanitized[sanitizedKey] = sanitizeText(value);
    } else if (typeof value === 'object' && value !== null) {
      sanitized[sanitizedKey] = sanitizeProperties(value);
    } else {
      sanitized[sanitizedKey] = value;
    }
  }

  return sanitized;
}
