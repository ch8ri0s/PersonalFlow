/**
 * Story 5.12: GmailContactExtractor — inline classifier filter
 *
 * Verifies:
 *  - Classifier returning should_create_suggestion=false drops the sender
 *    (not added to discoveredContacts), increments noise_filtered counter.
 *  - Same noisy sender across N messages: classifier called once (cache hit),
 *    counter increments by exactly 1.
 *  - Classifier returning should_create_suggestion=true: contact added normally.
 *  - ctx.classifier undefined: no filtering, contacts added (gate confirmation).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  extractContactsFromMessage,
  type ContactExtractionContext,
} from '../../../../../src/plugins/gmail/services/GmailContactExtractor';
import type {
  GmailMessageMetadata,
  DiscoveredContact,
  ScanProgress,
} from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import type { GmailScanSkipCache } from '../../../../../src/plugins/gmail/services/GmailScanSkipCache';
import type {
  ContactClassifier,
  ClassificationResult,
} from '../../../../../src/services/kg/integrations/ContactClassifier';

function makeSkipCache(): GmailScanSkipCache {
  return {
    getSkipReason: () => null,
    markAsSkipped: vi.fn(),
    clear: vi.fn(),
  } as unknown as GmailScanSkipCache;
}

function makeCompanyService() {
  return {
    extractCompanyFromEmail: vi.fn().mockReturnValue(null),
  };
}

function makeProgress(): ScanProgress {
  return {
    status: 'scanning',
    total_emails: 0,
    scanned_emails: 0,
    discovered_contacts: 0,
    duplicates_skipped: 0,
    started_at: new Date().toISOString(),
    noise_filtered: 0,
  };
}

function makeMessage(
  fromEmail: string,
  internalDate = '1700000000000'
): GmailMessageMetadata {
  return {
    id: `msg-${fromEmail}`,
    headers: [{ name: 'From', value: fromEmail }],
    internal_date: internalDate,
  };
}

function makeCtx(opts: {
  classifier?: Pick<ContactClassifier, 'classifyWithFallback' | 'classify'>;
  scanProgress?: ScanProgress;
  cache?: Map<string, ClassificationResult>;
}): ContactExtractionContext {
  return {
    userEmail: 'me@test.com',
    scanProgress: opts.scanProgress ?? makeProgress(),
    discoveredContacts: new Map<string, DiscoveredContact>(),
    skipCache: makeSkipCache(),
    companyExtractionService: makeCompanyService() as any,
    classifier: opts.classifier as ContactClassifier | undefined,
    senderClassificationCache: opts.cache,
  };
}

const NOISE_RESULT: ClassificationResult = {
  classification: 'automated_service',
  confidence: 0.95,
  should_create_suggestion: false,
  signals: ['prefix:notifications'],
};

const HUMAN_RESULT: ClassificationResult = {
  classification: 'business_contact',
  confidence: 0.85,
  should_create_suggestion: true,
  signals: ['corporate-domain'],
};

describe('GmailContactExtractor — Story 5.12 classifier filter', () => {
  describe('drops noise senders', () => {
    let classifier: { classifyWithFallback: ReturnType<typeof vi.fn> };
    let progress: ScanProgress;
    let ctx: ContactExtractionContext;
    let cache: Map<string, ClassificationResult>;

    beforeEach(() => {
      classifier = {
        classifyWithFallback: vi.fn().mockResolvedValue(NOISE_RESULT),
      };
      progress = makeProgress();
      cache = new Map();
      ctx = makeCtx({ classifier, scanProgress: progress, cache });
    });

    it('does NOT add the sender to discoveredContacts when classifier says should_create_suggestion=false', async () => {
      await extractContactsFromMessage(
        makeMessage('notifications@stripe.com'),
        ctx
      );
      expect(ctx.discoveredContacts.has('notifications@stripe.com')).toBe(
        false
      );
      expect(ctx.discoveredContacts.size).toBe(0);
    });

    it('increments noise_filtered counter on first classifier drop', async () => {
      await extractContactsFromMessage(
        makeMessage('notifications@stripe.com'),
        ctx
      );
      expect(progress.noise_filtered).toBe(1);
    });

    it('caches classification result so the same noisy sender across many messages classifies once', async () => {
      // Same sender appears in 5 different messages.
      for (let i = 0; i < 5; i++) {
        await extractContactsFromMessage(
          makeMessage('notifications@stripe.com', String(1700000000000 + i)),
          ctx
        );
      }
      // classifyWithFallback() called exactly once (cache hit on 2..5).
      expect(classifier.classifyWithFallback).toHaveBeenCalledTimes(1);
      // Counter incremented by exactly 1 (per UNIQUE noisy sender).
      expect(progress.noise_filtered).toBe(1);
      expect(ctx.discoveredContacts.size).toBe(0);
    });

    it('counts unique noisy senders separately (one per drop, not per message)', async () => {
      classifier.classifyWithFallback
        .mockResolvedValueOnce(NOISE_RESULT)
        .mockResolvedValueOnce(NOISE_RESULT);

      await extractContactsFromMessage(makeMessage('notifications@a.com'), ctx);
      await extractContactsFromMessage(makeMessage('newsletter@b.com'), ctx);

      expect(classifier.classifyWithFallback).toHaveBeenCalledTimes(2);
      expect(progress.noise_filtered).toBe(2);
      expect(ctx.discoveredContacts.size).toBe(0);
    });
  });

  describe('passes through human senders', () => {
    it('adds the sender to discoveredContacts when classifier says should_create_suggestion=true', async () => {
      const classifier = {
        classifyWithFallback: vi.fn().mockResolvedValue(HUMAN_RESULT),
      };
      const progress = makeProgress();
      const ctx = makeCtx({
        classifier,
        scanProgress: progress,
        cache: new Map(),
      });

      await extractContactsFromMessage(makeMessage('alice@acme.com'), ctx);

      expect(ctx.discoveredContacts.has('alice@acme.com')).toBe(true);
      expect(ctx.discoveredContacts.size).toBe(1);
      expect(progress.noise_filtered).toBe(0);
    });

    it('does not re-classify the same human sender across messages (cache hit)', async () => {
      const classifier = {
        classifyWithFallback: vi.fn().mockResolvedValue(HUMAN_RESULT),
      };
      const ctx = makeCtx({
        classifier,
        cache: new Map(),
      });

      // Two messages from the same human sender.
      await extractContactsFromMessage(
        makeMessage('alice@acme.com', '1700000000000'),
        ctx
      );
      await extractContactsFromMessage(
        makeMessage('alice@acme.com', '1700000001000'),
        ctx
      );

      // upsertDiscoveredContact runs the classifier ONLY on first sighting
      // (the second call hits the existing-contact branch before the classifier).
      expect(classifier.classifyWithFallback).toHaveBeenCalledTimes(1);
      expect(ctx.discoveredContacts.size).toBe(1);
      expect(
        ctx.discoveredContacts.get('alice@acme.com')!.occurrence_count
      ).toBe(2);
    });
  });

  describe('classifier-undefined gate', () => {
    it('does NOT filter when ctx.classifier is undefined (existing call sites stay green)', async () => {
      const progress = makeProgress();
      const ctx = makeCtx({
        classifier: undefined,
        scanProgress: progress,
      });

      // Email that the classifier WOULD drop, but with no classifier wired
      // it must pass through.
      await extractContactsFromMessage(
        makeMessage('notifications@stripe.com'),
        ctx
      );

      expect(ctx.discoveredContacts.has('notifications@stripe.com')).toBe(true);
      expect(progress.noise_filtered).toBe(0);
    });
  });
});
