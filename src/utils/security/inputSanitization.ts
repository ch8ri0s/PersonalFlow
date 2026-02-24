// SPDX-License-Identifier: EUPL-1.2
/**
 * Input Sanitization Utilities
 * Security functions for sanitizing user input and preventing common attacks
 *
 * @module security/inputSanitization
 */

/**
 * Sanitize HTML by stripping script tags and event handlers
 * Prevents XSS attacks through user-generated content
 *
 * @param input - Raw HTML string
 * @returns Sanitized HTML string safe for rendering
 * @example
 * sanitizeHTML('<p>Hello</p><script>alert("xss")</script>')
 * // Returns: '<p>Hello</p>'
 */
export function sanitizeHTML(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  // Remove script tags and their content
  let sanitized = input.replace(
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    ''
  );

  // Remove event handlers (onclick, onerror, etc.)
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*[^\s>]*/gi, '');

  // Remove javascript: protocol
  sanitized = sanitized.replace(/javascript:/gi, '');

  // Remove data URIs that could contain scripts
  sanitized = sanitized.replace(/data:text\/html[^,]*,/gi, '');

  return sanitized.trim();
}

/**
 * Escape SQL special characters to prevent SQL injection
 * Note: Always prefer parameterized queries over string escaping
 *
 * @param input - Raw SQL string value
 * @returns Escaped SQL string
 * @example
 * sanitizeSQL("O'Reilly")
 * // Returns: "O''Reilly"
 */
export function sanitizeSQL(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  // Escape single quotes by doubling them (SQLite standard)
  return input.replace(/'/g, "''");
}

/**
 * Validate UUID format (v4)
 * Ensures entity IDs are properly formatted
 *
 * @param input - String to validate
 * @returns True if valid UUID v4 format
 * @example
 * validateUUID('550e8400-e29b-41d4-a716-446655440000') // true
 * validateUUID('not-a-uuid') // false
 */
export function validateUUID(input: string): boolean {
  if (!input || typeof input !== 'string') {
    return false;
  }

  const uuidV4Regex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidV4Regex.test(input);
}

/**
 * Sanitize file paths to prevent directory traversal attacks
 * Removes .. and absolute path indicators
 *
 * @param path - File path to sanitize
 * @returns Safe relative path
 * @example
 * sanitizeFilePath('../../../etc/passwd')
 * // Returns: 'etc/passwd'
 */
export function sanitizeFilePath(path: string): string {
  if (!path || typeof path !== 'string') {
    return '';
  }

  // Remove directory traversal attempts
  let sanitized = path.replace(/\.\./g, '');

  // Remove leading slashes (absolute paths)
  sanitized = sanitized.replace(/^\/+/, '');

  // Remove null bytes
  sanitized = sanitized.replace(/\0/g, '');

  // Normalize multiple slashes
  sanitized = sanitized.replace(/\/+/g, '/');

  return sanitized.trim();
}

/**
 * Escape special regex characters in a string
 * Safe for use in RegExp constructor
 *
 * @param string - String to escape
 * @returns Escaped string safe for regex
 * @example
 * escapeRegExp('example.com')
 * // Returns: 'example\\.com'
 */
export function escapeRegExp(string: string): string {
  if (!string || typeof string !== 'string') {
    return '';
  }

  // Escape all regex special characters
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Validate URL format and protocol
 * Ensures URLs are safe and use allowed protocols
 *
 * @param url - URL to validate
 * @param allowedProtocols - List of allowed protocols (default: ['http', 'https'])
 * @returns True if URL is valid and uses allowed protocol
 * @example
 * isValidURL('https://example.com') // true
 * isValidURL('javascript:alert(1)') // false
 * isValidURL('ftp://example.com', ['ftp']) // true
 */
export function isValidURL(
  url: string,
  allowedProtocols: string[] = ['http', 'https']
): boolean {
  if (!url || typeof url !== 'string') {
    return false;
  }

  try {
    const parsed = new URL(url);

    // Check protocol is in allowed list
    const protocol = parsed.protocol.replace(':', '');
    if (!allowedProtocols.includes(protocol.toLowerCase())) {
      return false;
    }

    // Ensure hostname exists
    if (!parsed.hostname) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Sanitize email address
 * Removes potentially dangerous characters and validates format
 *
 * @param email - Email address to sanitize
 * @returns Sanitized email or empty string if invalid
 * @example
 * sanitizeEmail('user@example.com') // 'user@example.com'
 * sanitizeEmail('user<script>@example.com') // ''
 */
export function sanitizeEmail(email: string): string {
  if (!email || typeof email !== 'string') {
    return '';
  }

  // Basic email regex (RFC 5322 simplified)
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Remove any HTML tags
  const cleaned = sanitizeHTML(email).trim().toLowerCase();

  // Validate format
  if (!emailRegex.test(cleaned)) {
    return '';
  }

  // Check for dangerous characters
  if (
    cleaned.includes('<') ||
    cleaned.includes('>') ||
    cleaned.includes('"') ||
    cleaned.includes("'")
  ) {
    return '';
  }

  return cleaned;
}

/**
 * Sanitize phone number
 * Removes non-numeric characters except +, -, (, ), and spaces
 *
 * @param phone - Phone number to sanitize
 * @returns Sanitized phone number
 * @example
 * sanitizePhone('+1 (555) 123-4567') // '+1 (555) 123-4567'
 * sanitizePhone('+1<script>555</script>') // '+1555'
 */
export function sanitizePhone(phone: string): string {
  if (!phone || typeof phone !== 'string') {
    return '';
  }

  // Remove HTML tags
  let sanitized = sanitizeHTML(phone);

  // Keep only valid phone characters
  sanitized = sanitized.replace(/[^0-9+\-() ]/g, '');

  return sanitized.trim();
}

/**
 * Sanitize sensitive data in log messages
 * Redacts tokens, passwords, and other sensitive information
 *
 * @param message - Log message that may contain sensitive data
 * @returns Sanitized log message with sensitive data redacted
 * @example
 * sanitizeLogMessage('Error: token=abc123 failed')
 * // Returns: 'Error: token=[REDACTED] failed'
 */
export function sanitizeLogMessage(message: string): string {
  if (!message || typeof message !== 'string') {
    return '';
  }

  let sanitized = message;

  // Redact common sensitive patterns
  const sensitivePatterns = [
    { pattern: /token[=:]\s*([^\s&]+)/gi, replacement: 'token=[REDACTED]' },
    {
      pattern: /password[=:]\s*([^\s&]+)/gi,
      replacement: 'password=[REDACTED]',
    },
    {
      pattern: /api[_-]?key[=:]\s*([^\s&]+)/gi,
      replacement: 'api_key=[REDACTED]',
    },
    { pattern: /secret[=:]\s*([^\s&]+)/gi, replacement: 'secret=[REDACTED]' },
    {
      pattern: /authorization:\s*bearer\s+([^\s&]+)/gi,
      replacement: 'authorization: bearer [REDACTED]',
    },
    {
      pattern: /access[_-]?token[=:]\s*([^\s&]+)/gi,
      replacement: 'access_token=[REDACTED]',
    },
    {
      pattern: /refresh[_-]?token[=:]\s*([^\s&]+)/gi,
      replacement: 'refresh_token=[REDACTED]',
    },
  ];

  for (const { pattern, replacement } of sensitivePatterns) {
    sanitized = sanitized.replace(pattern, replacement);
  }

  return sanitized;
}

/**
 * Truncate string to maximum length
 * Prevents DoS attacks via extremely long inputs
 *
 * @param input - String to truncate
 * @param maxLength - Maximum allowed length
 * @param suffix - Suffix to append if truncated (default: '...')
 * @returns Truncated string
 * @example
 * truncateString('Very long text...', 10)
 * // Returns: 'Very lo...'
 */
export function truncateString(
  input: string,
  maxLength: number,
  suffix: string = '...'
): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  if (input.length <= maxLength) {
    return input;
  }

  return input.substring(0, maxLength - suffix.length) + suffix;
}

/**
 * Hash string for error reporting
 * Creates consistent hash for grouping similar errors
 *
 * @param input - String to hash
 * @returns Simple hash string (not cryptographically secure)
 * @example
 * hashString('Error: Connection failed')
 * // Returns: consistent hash value
 */
export function hashString(input: string): string {
  if (!input || typeof input !== 'string') {
    return '';
  }

  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }

  return Math.abs(hash).toString(36);
}
