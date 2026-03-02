// SPDX-License-Identifier: EUPL-1.2
/**
 * HTML Sanitization Utility
 * Prevents XSS attacks by sanitizing user-generated content
 */

import DOMPurify from 'isomorphic-dompurify';

/**
 * Sanitize HTML content to prevent XSS attacks
 * @param dirty - Potentially unsafe HTML string
 * @param allowedTags - Optional array of allowed HTML tags
 * @returns Sanitized HTML string
 */
export function sanitizeHtml(
  dirty: string | undefined | null,
  allowedTags?: string[]
): string {
  if (!dirty) return '';

  const config = allowedTags
    ? { ALLOWED_TAGS: allowedTags }
    : {
        ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'br'],
        ALLOWED_ATTR: ['href', 'title'],
      };

  return DOMPurify.sanitize(dirty, config);
}

/**
 * Sanitize text content (strips all HTML)
 * @param dirty - Potentially unsafe string
 * @returns Plain text string
 */
export function sanitizeText(dirty: string | undefined | null): string {
  if (!dirty) return '';

  return DOMPurify.sanitize(dirty, { ALLOWED_TAGS: [] });
}

/**
 * React component wrapper for sanitized HTML
 * Use with dangerouslySetInnerHTML
 */
export function createSafeHtml(
  dirty: string | undefined | null,
  allowedTags?: string[]
): { __html: string } {
  return {
    __html: sanitizeHtml(dirty, allowedTags),
  };
}
