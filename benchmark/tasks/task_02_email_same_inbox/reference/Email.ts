// SPDX-License-Identifier: EUPL-1.2
/**
 * Email match-normalization.
 *
 * Two surfaces:
 *   - `EmailNormalizer` class — full-fidelity normalization with alias stripping,
 *     Gmail-dot handling, and `googlemail.com → gmail.com` domain canonicalization.
 *     Used by the scoring pipeline (`ContactDeduplicationStrategy`, `DedupeKeyService`).
 *   - `normalizeForMatch(email)` — minimal `trim().toLowerCase()` only. Preserves
 *     invalid-but-non-empty inputs so bulk-import dedup still groups data-quality
 *     outliers (`"bademail"` → `"bademail"`). Used by `DuplicateDetectionService`
 *     and `ValidationService` cross-row matching.
 *
 * **Match-side, NOT validation-side.** For acceptable-to-store checks, use
 * `src/shared/validation/field/Email.ts` — different concerns, must not unify.
 *
 * @module shared/matching/normalize
 * @see FR-028: Contact normalization - emails
 */

/**
 * Minimal email normalization for cross-row match comparison.
 *
 * Returns `email.trim().toLowerCase()` — no alias stripping, no domain
 * canonicalization. Empty/non-string input returns `""`. Invalid-but-non-empty
 * inputs (no `@`, malformed domain) pass through unchanged so bulk-import
 * dedup still pairs data-quality outliers.
 *
 * Use this instead of `EmailNormalizer.normalize()` when you need to compare
 * raw stored emails without the canonicalization transforms applied.
 */
export function normalizeForMatch(email: string): string {
  if (!email || typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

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

  /**
   * Basic email regex for validation.
   *
   * Domain segments use `[^\s@.]+` (dots forbidden inside a segment) so each
   * dot in the domain part is unambiguously a separator. This avoids the
   * backtracking ambiguity Sonar's S5852 / S5856 flags on patterns like
   * `[^\s@]+\.[^\s@]+` where both classes can match dots.
   *
   * For validation-grade email checks, prefer `src/shared/validation/field/Email.ts`.
   */
  private static readonly EMAIL_REGEX = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;

  /** RFC 5321 maximum email length (254 chars). Defense against ReDoS via long inputs. */
  private static readonly MAX_EMAIL_LENGTH = 254;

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
    if (!trimmed || trimmed.length > EmailNormalizer.MAX_EMAIL_LENGTH) {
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

  /**
   * Determines whether two email addresses route to the same inbox.
   *
   * Both addresses are lowercased and trimmed, `+aliases` are always stripped,
   * and for Gmail-family domains (gmail.com / googlemail.com) dots in the local
   * part are ignored and the domain is canonicalized to gmail.com. For any other
   * domain, dots in the local part ARE significant.
   *
   * Returns false when either input is empty or has no `@`.
   *
   * @param email1 - First email address
   * @param email2 - Second email address
   * @returns True if both addresses reach the same mailbox
   */
  isSameInbox(email1: string, email2: string): boolean {
    const key1 = this.inboxKey(email1);
    const key2 = this.inboxKey(email2);
    if (key1 === null || key2 === null) {
      return false;
    }
    return key1 === key2;
  }

  /**
   * Builds a canonical `local@domain` inbox key, or null when the address is
   * empty or has no `@`.
   */
  private inboxKey(email: string): string | null {
    if (!email || typeof email !== 'string') {
      return null;
    }

    const normalized = email.trim().toLowerCase();
    const atIndex = normalized.lastIndexOf('@');
    if (atIndex <= 0 || atIndex === normalized.length - 1) {
      return null;
    }

    let localPart = normalized.substring(0, atIndex);
    const domain = normalized.substring(atIndex + 1);

    // Always strip +alias
    const plusIndex = localPart.indexOf('+');
    if (plusIndex !== -1) {
      localPart = localPart.substring(0, plusIndex);
    }

    const canonicalDomain =
      EmailNormalizer.DOMAIN_ALIASES.get(domain) ?? domain;

    // Gmail-family: dots in the local part are not significant
    if (EmailNormalizer.GMAIL_DOMAINS.has(domain)) {
      localPart = localPart.replace(/\./g, '');
    }

    if (!localPart) {
      return null;
    }

    return `${localPart}@${canonicalDomain}`;
  }
}
