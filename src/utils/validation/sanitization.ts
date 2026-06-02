// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable no-control-regex -- intentional: security sanitization must detect control chars */
/**
 * Security-focused sanitization functions
 *
 * Covers: HTML sanitization, CSV injection prevention, filename sanitization,
 * SQL input validation, XSS pattern detection.
 */

/**
 * Local shape for sanitization results — formerly imported from the
 * deleted `./types` module. Kept inline because sanitization is the
 * only remaining consumer in this directory.
 */
interface ValidationResult<T = unknown> {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedValue?: T;
}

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
} catch (_error) {
  // DOMPurify not available in Node.js environment, use fallback
}

// Common XSS patterns (enhanced)
export const XSS_PATTERNS = [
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

// Dangerous patterns for CSV injection prevention
export const CSV_INJECTION_PATTERNS: RegExp[] = [
  /^[=@+-]/, // Starts with formula characters
  new RegExp('[\\u0000-\\u001F]'), // Control characters (0-31)
  new RegExp('[\\u007F-\\u009F]'), // Extended control characters (127-159)
];

/**
 * Enhanced XSS detection with additional patterns
 */
export function detectXSSPatterns(value: string): string[] {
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
      .replace(
        new RegExp('[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]', 'g'),
        ''
      )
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
 * Sanitize a plain text input by stripping control characters
 */
export function sanitizeInput(input: string): string {
  if (!input || typeof input !== 'string') return '';

  // Remove control characters (but allow common whitespace)
  const controlCharRegex = new RegExp(
    '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]',
    'g'
  );
  const cleaned = input.replace(controlCharRegex, '');

  return cleaned.trim();
}

/**
 * Sanitize a filename by replacing dangerous characters
 */
export function sanitizeFileName(fileName: string): string {
  if (!fileName || typeof fileName !== 'string') return '';

  const controlCharRegex = new RegExp(
    '[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]',
    'g'
  );
  const cleaned = fileName
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(controlCharRegex, '')
    .replace(/\s+/g, '_')
    .substring(0, 255);

  return cleaned || 'untitled';
}

/**
 * Validate an input string for SQL injection patterns
 * Returns true when the input is safe (no patterns detected)
 */
export function validateSQLInput(input: string): boolean {
  if (!input || typeof input !== 'string') return false;

  const sqlInjectionPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|UNION)\b)/i,
    /(--|\/\*|\*\/)/,
    /[';]/,
  ];

  return !sqlInjectionPatterns.some((pattern) => pattern.test(input));
}

// Re-export DOMPurify reference for modules that need it (e.g. textValidation)
export { DOMPurify };
