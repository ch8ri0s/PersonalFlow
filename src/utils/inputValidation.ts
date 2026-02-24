// SPDX-License-Identifier: EUPL-1.2
/**
 * Input Validation Utilities
 *
 * Security-focused input validation for domains, emails, and signatures.
 * Prevents injection attacks and malformed data from entering the system.
 */

import * as validator from 'validator';

/**
 * Input validation error for security issues
 */
export class InputValidationError extends Error {
  constructor(
    message: string,
    public readonly invalidInput?: string
  ) {
    super(message);
    this.name = 'InputValidationError';
  }
}

/**
 * InputValidator - Static utility class for security-focused input validation
 */
export class InputValidator {
  // Maximum lengths for various inputs
  private static readonly MAX_EMAIL_LENGTH = 254;
  private static readonly MAX_DOMAIN_LENGTH = 253;
  private static readonly MAX_SIGNATURE_LENGTH = 5000;

  // Domain validation pattern
  private static readonly DOMAIN_PATTERN =
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

  /**
   * Validate and sanitize email address
   * @param email Email to validate
   * @returns Validated email address
   * @throws InputValidationError if email is invalid
   */
  static validateEmail(email: string): string {
    if (!email || typeof email !== 'string') {
      throw new InputValidationError('Email is required', email);
    }

    const trimmed = email.trim().toLowerCase();

    if (trimmed.length === 0) {
      throw new InputValidationError('Email cannot be empty', email);
    }

    if (trimmed.length > this.MAX_EMAIL_LENGTH) {
      throw new InputValidationError(
        `Email exceeds maximum length of ${this.MAX_EMAIL_LENGTH}`,
        email
      );
    }

    if (!validator.isEmail(trimmed)) {
      throw new InputValidationError('Invalid email format', email);
    }

    return trimmed;
  }

  /**
   * Validate and sanitize domain
   * @param domain Domain to validate
   * @returns Validated domain
   * @throws InputValidationError if domain is invalid
   */
  static validateDomain(domain: string): string {
    if (!domain || typeof domain !== 'string') {
      throw new InputValidationError('Domain is required', domain);
    }

    const trimmed = domain.trim().toLowerCase();

    if (trimmed.length === 0) {
      throw new InputValidationError('Domain cannot be empty', domain);
    }

    if (trimmed.length > this.MAX_DOMAIN_LENGTH) {
      throw new InputValidationError(
        `Domain exceeds maximum length of ${this.MAX_DOMAIN_LENGTH}`,
        domain
      );
    }

    // Remove protocol if present
    let cleanDomain = trimmed
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0];

    // Remove port if present
    cleanDomain = cleanDomain.split(':')[0];

    if (!this.DOMAIN_PATTERN.test(cleanDomain)) {
      throw new InputValidationError('Invalid domain format', domain);
    }

    return cleanDomain;
  }

  /**
   * Validate and sanitize email signature text
   * @param signature Signature text to validate
   * @returns Validated signature or empty string if null/undefined
   */
  static validateSignature(signature: string | null | undefined): string {
    if (!signature || typeof signature !== 'string') {
      return '';
    }

    const trimmed = signature.trim();

    if (trimmed.length === 0) {
      return '';
    }

    if (trimmed.length > this.MAX_SIGNATURE_LENGTH) {
      // Truncate rather than throw for signatures
      return trimmed.substring(0, this.MAX_SIGNATURE_LENGTH);
    }

    // Remove potentially dangerous characters but keep most formatting
    const noControlChars = trimmed.replace(
      // eslint-disable-next-line no-control-regex
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,
      ''
    );

    return noControlChars
      .replace(/<script[^>]*>.*?<\/script>/gi, '') // Remove script tags
      .replace(/javascript:/gi, '') // Remove javascript: protocol
      .replace(/on\w+\s*=/gi, ''); // Remove event handlers
  }

  /**
   * Check if email is valid without throwing
   * @param email Email to check
   * @returns true if valid, false otherwise
   */
  static isValidEmail(email: string): boolean {
    try {
      this.validateEmail(email);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check if domain is valid without throwing
   * @param domain Domain to check
   * @returns true if valid, false otherwise
   */
  static isValidDomain(domain: string): boolean {
    try {
      this.validateDomain(domain);
      return true;
    } catch {
      return false;
    }
  }
}
