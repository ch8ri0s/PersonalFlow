// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactClassifier - Story 5.7 / 5.12 / 5.13
 *
 * Two-stage email-sender classifier:
 *
 *  Stage 1 (sync, deterministic, <1 ms / sender):
 *    - Header rules (Story 5.13): RFC 2369 / 3834 / 5321 signals.
 *    - Prefix rules (Story 5.7): noreply@, newsletter@, etc.
 *    - Domain + behavioral signals (Story 38.4).
 *
 *  Stage 2 (async, optional Gemma 3 1B fallback — Story 5.13):
 *    - Only fires when stage-1 confidence is in the squishy middle band
 *      [0.5, 0.75], the LLM call cap hasn't been hit, and the classifier
 *      was constructed with an `llmFallback` dependency.
 *    - Adopts the LLM verdict only if its confidence beats stage-1.
 *
 * Privacy-first: only processes email addresses, display names, and
 * sender-classification headers — no message body, no recipient set.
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
  /**
   * Story 5.13: which rules contributed to this verdict. Useful for tests +
   * diagnostics. Examples:
   *   ['list-unsubscribe']
   *   ['prefix:noreply']
   *   ['prefix:hello', 'llm-fallback']
   *
   * Always present (empty array when no rule fired — e.g., the default
   * business-contact branch with no behavioral signals).
   */
  signals: string[];
}

/**
 * Story 5.13: Stage-2 LLM band. When stage-1 confidence falls inside this
 * inclusive range, the optional LLM fallback gets a chance to improve the
 * verdict. Outside the band stage-1 is decisive (high confidence) or trivial
 * (very low confidence — usually means we already gave up).
 */
export const LLM_FALLBACK_BAND = { lower: 0.5, upper: 0.75 } as const;

/**
 * Story 5.13: header-driven classification rules in evaluation order.
 *
 * `match(value)` runs against the trimmed lowercased header value. The first
 * non-empty header whose `match` returns true produces a drop verdict at the
 * stated `confidence`, with the `signal` recorded for diagnostics.
 *
 * Adding a new RFC header rule = one entry; no new if-block.
 */
const HEADER_RULES: ReadonlyArray<{
  header: string;
  match: (value: string) => boolean;
  classification: ContactType;
  confidence: number;
  signal: string;
}> = [
  // RFC 2369 / RFC 8058 — any List-Unsubscribe value means bulk mailing list.
  {
    header: 'list-unsubscribe',
    match: () => true,
    classification: 'mailing_list',
    confidence: 0.95,
    signal: 'list-unsubscribe',
  },
  // RFC 5322 — Precedence: bulk | list | junk
  {
    header: 'precedence',
    match: (v) => /^(bulk|list|junk)$/i.test(v),
    classification: 'mailing_list',
    confidence: 0.95,
    signal: 'precedence',
  },
  // RFC 3834 — Auto-Submitted: auto-generated | auto-replied | auto-notified
  {
    header: 'auto-submitted',
    match: (v) => /^auto-(generated|replied|notified)/i.test(v),
    classification: 'automated_service',
    confidence: 0.95,
    signal: 'auto-submitted',
  },
  // Microsoft / Exchange marker for auto-response loops.
  {
    header: 'x-auto-response-suppress',
    match: () => true,
    classification: 'automated_service',
    confidence: 0.9,
    signal: 'x-auto-response-suppress',
  },
  // RFC 5321 — null sender (`<>`) = bounce.
  {
    header: 'return-path',
    match: (v) => v === '<>',
    classification: 'automated_service',
    confidence: 0.95,
    signal: 'return-path-null',
  },
];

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

/**
 * Prefix-rule table consumed by `classifyByPrefixAndDomain`. First match
 * wins. Adding a new prefix bucket = one entry.
 */
const PREFIX_RULES: ReadonlyArray<{
  patterns: string[];
  classification: ContactType;
  confidence: number;
}> = [
  {
    patterns: AUTO_PREFIXES,
    classification: 'automated_service',
    confidence: 0.95,
  },
  { patterns: LIST_PREFIXES, classification: 'mailing_list', confidence: 0.9 },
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

/**
 * Story 5.13: Stage-2 LLM dependency. Injected at construction time so the
 * classifier stays pure and testable. Implementations are expected to handle
 * their own caching, rate limiting, and call-cap accounting — the classifier
 * just decides WHEN to call.
 */
export type LlmFallbackFn = (input: {
  email: string;
  displayName?: string;
  headers?: Record<string, string>;
}) => Promise<{ classification: ContactType; confidence: number }>;

export interface ContactClassifierOptions {
  llmFallback?: LlmFallbackFn;
}

export class ContactClassifier {
  private readonly llmFallback?: LlmFallbackFn;

  constructor(options: ContactClassifierOptions = {}) {
    this.llmFallback = options.llmFallback;
  }

  /**
   * Classify an email contact by analyzing its prefix, domain, and behavioral
   * signals. Synchronous — no LLM call.
   *
   * Supports three call signatures for backward compatibility:
   *   classify(email)
   *   classify(email, displayName)                 ← legacy 2-param string form
   *   classify(email, options)                     ← Story 38.4 options form
   *   classify(email, options | displayName, headers)
   *     ← Story 5.13: optional headers (lower-cased keys) trigger header rules
   */
  classify(
    email: string,
    displayNameOrOptions?: string | ClassifyOptions,
    headers?: Record<string, string>
  ): ClassificationResult {
    const opts: ClassifyOptions =
      typeof displayNameOrOptions === 'string'
        ? { displayName: displayNameOrOptions }
        : (displayNameOrOptions ?? {});

    const normalized = (email || '').toLowerCase().trim();

    // Invalid or empty email — treat as automated (never create suggestion).
    if (!normalized || !normalized.includes('@')) {
      return {
        classification: 'automated_service',
        confidence: 1.0,
        should_create_suggestion: false,
        signals: ['invalid-email'],
      };
    }

    const prefix = normalized.split('@')[0] || '';
    const domain = normalized.split('@')[1] || '';

    // Stage 1a — RFC header rules (Story 5.13). Strongest deterministic signal.
    const headerVerdict = this.classifyByHeaders(headers);

    // Stage 1b — prefix / domain / behavioral (Story 5.7 / 38.4).
    const prefixVerdict = this.classifyByPrefixAndDomain(prefix, domain, opts);

    if (headerVerdict && prefixVerdict) {
      // Both fired — keep the higher-confidence verdict, merge signals.
      const winner =
        headerVerdict.confidence >= prefixVerdict.confidence
          ? headerVerdict
          : prefixVerdict;
      return {
        ...winner,
        signals: [...headerVerdict.signals, ...prefixVerdict.signals],
      };
    }

    return headerVerdict ?? prefixVerdict;
  }

  /**
   * Story 5.13: Stage-1 + optional Stage-2. When stage-1 confidence falls in
   * `LLM_FALLBACK_BAND` AND an `llmFallback` is wired, we ask the LLM for a
   * second opinion. We adopt the LLM's verdict only if its confidence beats
   * stage-1 — otherwise the stage-1 result stands unchanged.
   *
   * Backward-compatible: callers that don't construct with a fallback OR don't
   * want async behavior can keep using `classify()`.
   */
  async classifyWithFallback(
    email: string,
    displayNameOrOptions?: string | ClassifyOptions,
    headers?: Record<string, string>
  ): Promise<ClassificationResult> {
    const stage1 = this.classify(email, displayNameOrOptions, headers);

    if (!this.llmFallback) return stage1;
    if (
      stage1.confidence < LLM_FALLBACK_BAND.lower ||
      stage1.confidence > LLM_FALLBACK_BAND.upper
    ) {
      return stage1;
    }

    const opts: ClassifyOptions =
      typeof displayNameOrOptions === 'string'
        ? { displayName: displayNameOrOptions }
        : (displayNameOrOptions ?? {});

    const llmResult = await this.llmFallback({
      email,
      displayName: opts.displayName,
      headers,
    });

    if (llmResult.confidence > stage1.confidence) {
      const should_create_suggestion =
        llmResult.classification === 'business_contact' ||
        llmResult.classification === 'personal_contact';
      return {
        classification: llmResult.classification,
        confidence: llmResult.confidence,
        should_create_suggestion,
        signals: [...stage1.signals, 'llm-fallback'],
      };
    }

    return stage1;
  }

  // ---- private helpers ----

  /** Story 5.13: header-driven verdicts (RFC 2369 / 3834 / 5321).
   *  Rules are evaluated in order; first match wins. Data-driven so adding
   *  a new RFC signal is one row, not another if-block. */
  private classifyByHeaders(
    headers?: Record<string, string>
  ): ClassificationResult | null {
    if (!headers) return null;
    for (const rule of HEADER_RULES) {
      const value = (headers[rule.header] ?? '').trim();
      if (value.length === 0) continue;
      if (rule.match(value)) {
        return {
          classification: rule.classification,
          confidence: rule.confidence,
          should_create_suggestion: false,
          signals: [rule.signal],
        };
      }
    }
    return null;
  }

  /** Existing Story 5.7 + 38.4 prefix / domain / behavioral logic. */
  private classifyByPrefixAndDomain(
    prefix: string,
    domain: string,
    opts: ClassifyOptions
  ): ClassificationResult {
    for (const rule of PREFIX_RULES) {
      if (this.matchesPrefix(prefix, rule.patterns)) {
        return {
          classification: rule.classification,
          confidence: rule.confidence,
          should_create_suggestion: false,
          signals: [`prefix:${prefix}`],
        };
      }
    }

    const isPublic = domain && isPublicEmailProvider(domain);
    return this.applyBehavioralSignals(
      {
        classification: isPublic ? 'personal_contact' : 'business_contact',
        confidence: isPublic ? 0.8 : 0.85,
        should_create_suggestion: true,
        signals: [isPublic ? 'public-domain' : 'corporate-domain'],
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
    const signals = [...base.signals];

    const fromCount = opts.fromCount ?? 0;
    const toCount = opts.toCount ?? 0;
    const occurrenceCount = opts.occurrenceCount ?? 1;

    // Send-only penalty: user only received from this address (never replied/emailed them)
    if (fromCount > 0 && toCount === 0) {
      confidence -= 0.2;
      signals.push('send-only-penalty');
      if (occurrenceCount <= 2) {
        return {
          classification: 'mailing_list',
          confidence: 0.9,
          should_create_suggestion: false,
          signals: [...signals, 'send-only-mailing-list'],
        };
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
        signals.push('generic-name-penalty');
      }
    }

    const should_create_suggestion = confidence >= 0.5;
    return { classification, confidence, should_create_suggestion, signals };
  }

  /** Check if the email prefix exactly matches any pattern in the list */
  private matchesPrefix(prefix: string, patterns: string[]): boolean {
    return patterns.some((pattern) => prefix === pattern);
  }
}
