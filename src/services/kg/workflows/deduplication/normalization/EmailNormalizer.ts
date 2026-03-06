// SPDX-License-Identifier: EUPL-1.2
/**
 * Email Normalizer
 *
 * Normalizes email addresses for accurate deduplication comparison.
 * Handles case normalization, +alias stripping, and optional Gmail dot handling.
 *
 * @module deduplication/normalization
 * @see FR-028: Contact normalization - emails
 */

/**
 * Configuration options for EmailNormalizer
 */
export interface EmailNormalizerOptions {
  /**
   * Strip +aliases from local part (e.g., john+work@gmail.com -> john@gmail.com)
   * @default true
   */
  stripAliases?: boolean;

  /**
   * Normalize Gmail dots (john.smith@gmail.com -> johnsmith@gmail.com)
   * @default false
   */
  normalizeGmailDots?: boolean;
}

/**
 * Email normalizer for deduplication
 *
 * @example
 * ```typescript
 * const normalizer = new EmailNormalizer();
 * normalizer.normalize('John+Work@GMAIL.COM'); // 'john@gmail.com'
 * normalizer.areEqual('john@example.com', 'JOHN@example.com'); // true
 * ```
 */
export class EmailNormalizer {
  private readonly stripAliases: boolean;
  private readonly normalizeGmailDots: boolean;

  /** Gmail-like domains where dots in local part are ignored */
  private static readonly GMAIL_DOMAINS = new Set([
    'gmail.com',
    'googlemail.com',
  ]);

  /** Domain aliases to canonicalize (maps alternate domains to canonical form) */
  private static readonly DOMAIN_ALIASES: Map<string, string> = new Map([
    ['googlemail.com', 'gmail.com'],
  ]);

  /** Basic email regex for validation */
  private static readonly EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  /**
   * Creates a new EmailNormalizer
   *
   * @param options - Configuration options
   */
  constructor(options: EmailNormalizerOptions = {}) {
    this.stripAliases = options.stripAliases ?? true;
    this.normalizeGmailDots = options.normalizeGmailDots ?? false;
  }

  /**
   * Normalizes an email address for comparison
   *
   * @param email - Email address to normalize
   * @returns Normalized email address
   */
  normalize(email: string): string {
    if (!email || typeof email !== 'string') {
      return '';
    }

    // Trim and lowercase
    let normalized = email.trim().toLowerCase();

    if (!normalized) {
      return '';
    }

    // Split into local and domain parts
    const atIndex = normalized.lastIndexOf('@');
    if (atIndex === -1) {
      return normalized;
    }

    let localPart = normalized.substring(0, atIndex);
    const domain = normalized.substring(atIndex + 1);

    // Strip +alias from local part
    if (this.stripAliases) {
      const plusIndex = localPart.indexOf('+');
      if (plusIndex !== -1) {
        localPart = localPart.substring(0, plusIndex);
      }
    }

    // Normalize Gmail dots if enabled
    if (this.normalizeGmailDots && EmailNormalizer.GMAIL_DOMAINS.has(domain)) {
      localPart = localPart.replace(/\./g, '');
    }

    // Canonicalize domain aliases (e.g., googlemail.com → gmail.com)
    const canonicalDomain =
      EmailNormalizer.DOMAIN_ALIASES.get(domain) ?? domain;

    return `${localPart}@${canonicalDomain}`;
  }

  /**
   * Normalizes an array of emails
   *
   * @param emails - Array of email addresses
   * @returns Array of normalized emails
   */
  normalizeAll(emails: string[]): string[] {
    return emails.map((email) => this.normalize(email));
  }

  /**
   * Normalizes and deduplicates an array of emails
   *
   * @param emails - Array of email addresses
   * @returns Array of unique normalized emails
   */
  normalizeAllUnique(emails: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

    for (const email of emails) {
      const normalized = this.normalize(email);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        result.push(normalized);
      }
    }

    return result;
  }

  /**
   * Checks if two emails are equal after normalization
   *
   * @param email1 - First email
   * @param email2 - Second email
   * @returns True if emails are equal after normalization
   */
  areEqual(email1: string, email2: string): boolean {
    return this.normalize(email1) === this.normalize(email2);
  }

  /**
   * Validates email format
   *
   * @param email - Email to validate
   * @returns True if email has valid format
   */
  isValid(email: string): boolean {
    if (!email || typeof email !== 'string') {
      return false;
    }

    const trimmed = email.trim();
    if (!trimmed) {
      return false;
    }

    return EmailNormalizer.EMAIL_REGEX.test(trimmed);
  }

  /**
   * Extracts domain from email
   *
   * @param email - Email address
   * @returns Domain part or empty string if invalid
   */
  extractDomain(email: string): string {
    if (!email || typeof email !== 'string') {
      return '';
    }

    const normalized = email.trim().toLowerCase();
    const atIndex = normalized.lastIndexOf('@');

    if (atIndex === -1 || atIndex === normalized.length - 1) {
      return '';
    }

    return normalized.substring(atIndex + 1);
  }

  /**
   * Extracts local part from email (without +alias)
   *
   * @param email - Email address
   * @returns Local part or empty string if invalid
   */
  extractLocalPart(email: string): string {
    if (!email || typeof email !== 'string') {
      return '';
    }

    const normalized = email.trim().toLowerCase();
    const atIndex = normalized.lastIndexOf('@');

    if (atIndex === -1 || atIndex === 0) {
      return '';
    }

    let localPart = normalized.substring(0, atIndex);

    // Strip +alias
    const plusIndex = localPart.indexOf('+');
    if (plusIndex !== -1) {
      localPart = localPart.substring(0, plusIndex);
    }

    return localPart;
  }
}
