import { logger } from '../../../utils/logger';

/**
 * EmailValidator - Comprehensive email validation with security checks
 *
 * Extracted from CompanyExtractionService.ts (lines 358-413)
 * Handles all email validation logic with RFC 5322 compliance
 */
export class EmailValidator {
  /**
   * Validates email format using comprehensive security checks
   */
  static isValidEmail(email: string): boolean {
    // Null/undefined check
    if (!email || typeof email !== 'string') {
      return false;
    }

    // Basic structure validation
    if (!email.includes('@') || email.startsWith('@') || email.endsWith('@')) {
      return false;
    }

    // Check for multiple @ symbols
    const atCount = (email.match(/@/g) || []).length;
    if (atCount !== 1) {
      return false;
    }

    const [localPart, domainPart] = email.split('@');

    // Validate local part (before @)
    if (!localPart || localPart.length === 0 || localPart.length > 64) {
      return false;
    }

    // Check for invalid characters in local part (spaces not allowed)
    if (localPart.includes(' ')) {
      return false;
    }

    // Validate domain part (after @)
    if (!domainPart || domainPart.length === 0 || domainPart.length > 253) {
      return false;
    }

    // Check for invalid characters in domain (spaces, commas, etc.)
    if (domainPart.includes(' ') || domainPart.includes(',')) {
      return false;
    }

    // Check for malformed domains
    if (domainPart.startsWith('.') || domainPart.endsWith('.') ||
        domainPart.includes('..') || !domainPart.includes('.')) {
      return false;
    }

    // Check TLD validity (at least 2 characters)
    const domainParts = domainPart.split('.');
    const tld = domainParts[domainParts.length - 1];
    if (!tld || tld.length < 2) {
      return false;
    }

    // Advanced RFC 5322 regex for additional validation
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    return emailRegex.test(email);
  }

  /**
   * Extracts domain from email address
   */
  static extractDomain(email: string): string {
    return email.split('@')[1]?.toLowerCase() || '';
  }

  /**
   * Validates email and logs warnings for invalid formats
   */
  static validateWithLogging(email: string, context?: string): boolean {
    const isValid = this.isValidEmail(email);

    if (!isValid && email) {
      logger.warn('Invalid email provided for company extraction', {
        email: email.substring(0, 20) + '...', // Truncate for privacy
        context
      });
    }

    return isValid;
  }
}