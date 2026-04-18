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
 *
 * Groups:
 * - Original: newsletter, digest, marketing, etc.
 * - Commercial/transactional (38.2): sales, billing, orders, etc.
 * - Service/onboarding (38.2): help, service, success, etc.
 * - Generic roles (38.2): events, webinar, careers, etc.
 */
const LIST_PREFIXES = [
  // Original entries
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
  // Commercial / transactional
  'sales',
  'billing',
  'orders',
  'deals',
  'offers',
  'invoices',
  'receipts',
  'accounting',
  'purchasing',
  // Service / onboarding
  'help',
  'service',
  'success',
  'onboarding',
  'welcome',
  'invite',
  'register',
  'signup',
  'activation',
  // Generic roles
  'events',
  'webinar',
  'community',
  'careers',
  'hr',
  'legal',
  'compliance',
  'press',
  'media',
  'abuse',
  'privacy',
];

export interface ClassifyOptions {
  /** Display name for the contact */
  displayName?: string;
  /** Number of emails where the user received FROM this address */
  fromCount?: number;
  /** Number of emails where the user sent TO this address (To/Cc) */
  toCount?: number;
  /** Total number of times this address appeared */
  occurrenceCount?: number;
}

export class ContactClassifier {
  /**
   * Classify an email contact by analyzing its prefix, domain, and behavioral signals.
   *
   * Supports two call signatures for backward compatibility:
   *   classify(email)
   *   classify(email, displayName)           ← legacy 2-param form
   *   classify(email, options)               ← new options form (Story 38.4)
   */
  classify(
    email: string,
    displayNameOrOptions?: string | ClassifyOptions
  ): ClassificationResult {
    const opts: ClassifyOptions =
      typeof displayNameOrOptions === 'string'
        ? { displayName: displayNameOrOptions }
        : (displayNameOrOptions ?? {});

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

    // Priority 1: Automated service patterns (high-confidence, early exit)
    if (this.matchesPrefix(prefix, AUTO_PREFIXES)) {
      return {
        classification: 'automated_service',
        confidence: 0.95,
        should_create_suggestion: false,
      };
    }

    // Priority 2: Mailing list patterns (high-confidence, early exit)
    if (this.matchesPrefix(prefix, LIST_PREFIXES)) {
      return {
        classification: 'mailing_list',
        confidence: 0.9,
        should_create_suggestion: false,
      };
    }

    // Priority 3: Personal contact (public email provider)
    if (domain && isPublicEmailProvider(domain)) {
      return this.applyBehavioralSignals(
        {
          classification: 'personal_contact',
          confidence: 0.8,
          should_create_suggestion: true,
        },
        opts
      );
    }

    // Default: Business contact (corporate domain)
    return this.applyBehavioralSignals(
      {
        classification: 'business_contact',
        confidence: 0.85,
        should_create_suggestion: true,
      },
      opts
    );
  }

  /**
   * Apply behavioral signals (Story 38.4) to a base classification result.
   *
   * Send-only penalty: to_count === 0 → -0.2; if also occurrence_count ≤ 2 → mailing_list
   * Name-quality penalty: display name contains "Team"/"Support"/"Service" → -0.1
   * Confidence < 0.5 → should_create_suggestion = false
   */
  private applyBehavioralSignals(
    base: ClassificationResult,
    opts: ClassifyOptions
  ): ClassificationResult {
    if (
      !opts.fromCount &&
      !opts.toCount &&
      !opts.occurrenceCount &&
      !opts.displayName
    ) {
      return base;
    }

    let confidence = base.confidence;
    let classification = base.classification;

    const fromCount = opts.fromCount ?? 0;
    const toCount = opts.toCount ?? 0;
    const occurrenceCount = opts.occurrenceCount ?? 1;

    // Send-only penalty: user only received from this address (never replied/emailed them)
    if (fromCount > 0 && toCount === 0) {
      confidence -= 0.2;
      if (occurrenceCount <= 2) {
        classification = 'mailing_list';
        confidence = 0.9;
        return { classification, confidence, should_create_suggestion: false };
      }
    }

    // Name-quality penalty: generic team/role words in display name
    if (opts.displayName) {
      const nameUpper = opts.displayName.toUpperCase();
      if (
        nameUpper.includes('TEAM') ||
        nameUpper.includes('SUPPORT') ||
        nameUpper.includes('SERVICE')
      ) {
        confidence -= 0.1;
      }
    }

    const should_create_suggestion = confidence >= 0.5;
    return { classification, confidence, should_create_suggestion };
  }

  /** Check if the email prefix exactly matches any pattern in the list */
  private matchesPrefix(prefix: string, patterns: string[]): boolean {
    return patterns.some((pattern) => prefix === pattern);
  }
}
