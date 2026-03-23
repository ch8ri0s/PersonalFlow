// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Sanitization Utilities
 * Security functions for sanitizing error messages before displaying to users
 *
 * @module security/errorSanitization
 */

import { sanitizeHTML } from './inputSanitization';

// ErrorInfo type for React error boundaries
interface ErrorInfo {
  componentStack?: string;
}

/**
 * Remove sensitive paths and technical details from error message
 */
function removeSensitiveDetails(message: string): string {
  let sanitized = message;

  // Remove internal module names first (before file path removal)
  sanitized = sanitized.replace(/node_modules[/\\][\w\\/\-_.@]+/g, '[module]');

  // Remove file paths (Windows and Unix)
  sanitized = sanitized.replace(/[A-Za-z]:[/\\][\w\\/\-_.]+/g, '[path]');
  sanitized = sanitized.replace(/\/[\w\\/\-_.]+/g, '[path]');

  // Remove stack trace references
  sanitized = sanitized.replace(/at\s+[\w.<>]+\s+\([^)]+\)/g, '');

  // Remove line/column numbers (after path removal)
  sanitized = sanitized.replace(/:\d+:\d+/g, '');
  sanitized = sanitized.replace(/:\d+/g, '');

  return sanitized;
}

/**
 * Check if error name indicates a technical error that should be hidden
 */
function isTechnicalErrorName(errorName: string): boolean {
  return (
    errorName === 'TypeError' ||
    errorName === 'ReferenceError' ||
    errorName === 'SyntaxError'
  );
}

/**
 * Get user-friendly message for common error patterns
 */
function getUserFriendlyMessage(message: string): string | null {
  const errorMappings: Record<string, string> = {
    'Cannot read property': 'An unexpected data error occurred',
    'Cannot read properties of undefined': 'An unexpected data error occurred',
    'Cannot read properties of null': 'An unexpected data error occurred',
    'undefined is not an object': 'An unexpected data error occurred',
    'null is not an object': 'An unexpected data error occurred',
    NetworkError: 'A network error occurred. Please check your connection.',
    'Failed to fetch':
      'Unable to connect to the server. Please check your connection.',
  };

  for (const [pattern, userMessage] of Object.entries(errorMappings)) {
    if (message.includes(pattern)) {
      return userMessage;
    }
  }

  return null;
}

/**
 * Check if message is too technical for users
 */
function isTooTechnical(message: string): boolean {
  return (
    message.includes('Uncaught') ||
    message.includes('Promise') ||
    message.length > 200
  );
}

/**
 * Sanitize error message for display to users
 * Removes file paths, internal implementation details in production
 *
 * @param error - Error object to sanitize
 * @param isProduction - Whether in production mode
 * @returns Sanitized error message safe for display
 * @example
 * sanitizeErrorForDisplay(new Error('/app/src/component.ts:42: undefined'))
 * // Production: 'An unexpected error occurred'
 * // Development: Shows full error
 */
export function sanitizeErrorForDisplay(
  error: Error,
  isProduction: boolean = process.env.NODE_ENV === 'production'
): string {
  if (!error || !(error instanceof Error)) {
    return 'An unexpected error occurred';
  }

  // In development, show full error
  if (!isProduction) {
    return sanitizeHTML(error.message);
  }

  // In production, sanitize sensitive information
  if (isTechnicalErrorName(error.name)) {
    return 'An unexpected error occurred';
  }

  let message = removeSensitiveDetails(error.message);

  // Check for user-friendly mappings
  const userMessage = getUserFriendlyMessage(message);
  if (userMessage) {
    return userMessage;
  }

  // If message is too technical, use generic message
  if (isTooTechnical(message)) {
    return 'An unexpected error occurred. Please try again.';
  }

  // Sanitize HTML in final message
  return sanitizeHTML(message);
}

/**
 * Sanitize component stack trace for display
 * Removes file paths and sensitive information
 *
 * @param stack - Component stack string
 * @param isProduction - Whether in production mode
 * @returns Sanitized stack trace
 * @example
 * sanitizeComponentStack('at Component (/app/src/App.tsx:42)')
 * // Production: 'at Component'
 */
export function sanitizeComponentStack(
  stack: string,
  isProduction: boolean = process.env.NODE_ENV === 'production'
): string {
  if (!stack || typeof stack !== 'string') {
    return '';
  }

  // In development, show full stack
  if (!isProduction) {
    return sanitizeHTML(stack);
  }

  // In production, remove file paths but keep component names
  let sanitized = stack;

  // Remove file paths but keep component hierarchy
  sanitized = sanitized.replace(/\s+\([^)]+\)/g, '');

  // Remove line numbers
  sanitized = sanitized.replace(/:\d+:\d+/g, '');

  return sanitizeHTML(sanitized);
}

/**
 * Hash error for reporting and grouping
 * Creates consistent hash for grouping similar errors
 *
 * @param error - Error object to hash
 * @returns Hash string for error grouping
 * @example
 * hashErrorForReporting(new Error('Connection failed'))
 * // Returns: consistent hash for this error type
 */
export function hashErrorForReporting(error: Error): string {
  if (!error || !(error instanceof Error)) {
    return '';
  }

  // Create normalized error signature
  let signature = error.name + ':' + error.message;

  // Remove variable parts (UUIDs, emails first, then numbers to preserve patterns)
  signature = signature.replace(
    /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi,
    'UUID'
  );
  signature = signature.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
    'EMAIL'
  );
  // Replace numbers last to avoid interfering with UUID/email patterns
  signature = signature.replace(/\d+/g, 'N');

  // Simple hash function
  let hash = 0;
  for (let i = 0; i < signature.length; i++) {
    const char = signature.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32bit integer
  }

  return Math.abs(hash).toString(36);
}

/**
 * Extract safe error context for reporting
 * Removes sensitive data but preserves useful debugging info
 *
 * @param error - Error object
 * @param errorInfo - React ErrorInfo object
 * @returns Safe error context for reporting
 * @example
 * getSafeErrorContext(error, errorInfo)
 * // Returns: { errorType, message, hash, timestamp }
 */
export function getSafeErrorContext(
  error: Error,
  errorInfo?: ErrorInfo
): Record<string, any> {
  const context: Record<string, any> = {
    errorType: error?.name || 'Error',
    message: sanitizeErrorForDisplay(error, true),
    hash: hashErrorForReporting(error),
    timestamp: new Date().toISOString(),
  };

  // Add component stack if available (sanitized)
  if (errorInfo?.componentStack) {
    context.componentHierarchy = sanitizeComponentStack(
      errorInfo.componentStack,
      true
    )
      .split('\n')
      .filter((line) => line.trim())
      .slice(0, 5) // Only top 5 components
      .join(' > ');
  }

  return context;
}

/**
 * Check if error is safe to display to user
 * Some errors contain sensitive information and should be hidden
 *
 * @param error - Error object to check
 * @returns True if safe to display, false if should be hidden
 * @example
 * isSafeToDisplay(new Error('Connection failed')) // true
 * isSafeToDisplay(new Error('API key invalid: sk_test_123')) // false
 */
export function isSafeToDisplay(error: Error): boolean {
  if (!error || !(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();

  // Patterns that indicate sensitive data
  const sensitivePatterns = [
    'password',
    'token',
    'api key',
    'api_key',
    'secret',
    'credential',
    'authorization',
    'bearer',
    'jwt',
    'session',
    'cookie',
  ];

  for (const pattern of sensitivePatterns) {
    if (message.includes(pattern)) {
      return false;
    }
  }

  return true;
}
