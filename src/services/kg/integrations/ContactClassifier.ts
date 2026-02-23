// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactClassifier - Story 5.7: Smart Gmail Contact Suggestion Intelligence
 *
 * Heuristic classification of email contacts by prefix patterns.
 * Pure deterministic — no AI model dependency.
 *
 * Classification order:
 * 1. automated_service (noreply, system, etc.) → filtered out
 * 2. mailing_list (newsletter, marketing, etc.) → filtered out
 * 3. personal_contact (public email provider + name)
 * 4. business_contact (corporate domain — default)
 *
 * Privacy-first: Only processes email addresses and display names.
 */
import { isPublicEmailProvider } from '../../../config/publicEmailProviders';

export type ContactType =
  | 'business_contact'
  | 'personal_contact'
  | 'automated_service'
  | 'mailing_list';

export interface ClassificationResult {
  classification: ContactType;
  confidence: number;
  should_create_suggestion: boolean;
}

/**
 * Automated service email prefixes.
 * These contacts are system-generated and should never become suggestions.
 *
 * Note: emailParser.ts has a strict subset (MACHINE_SENDER_PREFIXES) for
 * early pre-filtering. If adding new automated prefixes, consider whether
 * they should also be added there.
 */
const AUTO_PREFIXES = [
  'noreply',
  'no-reply',
  'no.reply',
  'do-not-reply',
  'donotreply',
  'notifications',
  'notification',
  'alerts',
  'alert',
  'system',
  'mailer-daemon',
  'postmaster',
  'bounce',
  'auto',
  'daemon',
  'robot',
  'bot',
  'auto-confirm',
  'root',
  'webmaster',
];

/**
 * Mailing list / generic role-based email prefixes.
 * These are non-personal addresses and should not become contact suggestions.
 */
const LIST_PREFIXES = [
  'newsletter',
  'digest',
  'updates',
  'update',
  'announce',
  'subscribe',
  'unsubscribe',
  'marketing',
  'campaign',
  'promo',
  'promotions',
  'info',
  'hello',
  'team',
  'support',
  'contact',
  'news',
  'weekly',
  'daily',
  'monthly',
  'feedback',
  'admin',
];

export class ContactClassifier {
  /**
   * Classify an email contact by analyzing its prefix and domain.
   *
   * @param email - The email address to classify
   * @param displayName - Optional display name for context
   */
  classify(email: string, _displayName?: string): ClassificationResult {
    const normalized = (email || '').toLowerCase().trim();

    // Invalid or empty email — treat as automated (never create suggestion)
    if (!normalized || !normalized.includes('@')) {
      return {
        classification: 'automated_service',
        confidence: 1.0,
        should_create_suggestion: false,
      };
    }

    const prefix = normalized.split('@')[0] || '';
    const domain = normalized.split('@')[1] || '';

    // Priority 1: Automated service patterns
    if (this.matchesPrefix(prefix, AUTO_PREFIXES)) {
      return {
        classification: 'automated_service',
        confidence: 0.95,
        should_create_suggestion: false,
      };
    }

    // Priority 2: Mailing list patterns
    if (this.matchesPrefix(prefix, LIST_PREFIXES)) {
      return {
        classification: 'mailing_list',
        confidence: 0.90,
        should_create_suggestion: false,
      };
    }

    // Priority 3: Personal contact (public email provider)
    if (domain && isPublicEmailProvider(domain)) {
      return {
        classification: 'personal_contact',
        confidence: 0.80,
        should_create_suggestion: true,
      };
    }

    // Default: Business contact (corporate domain)
    return {
      classification: 'business_contact',
      confidence: 0.85,
      should_create_suggestion: true,
    };
  }

  /** Check if the email prefix exactly matches any pattern in the list */
  private matchesPrefix(prefix: string, patterns: string[]): boolean {
    return patterns.some((pattern) => prefix === pattern);
  }
}
