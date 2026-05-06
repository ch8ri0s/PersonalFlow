/**
 * Tests for GmailContactExtractor
 * Story 38.3: Track Header Directionality in Gmail Extraction
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  extractContactsFromMessage,
  type ContactExtractionContext,
} from '../../../../../src/plugins/gmail/services/GmailContactExtractor';
import type {
  GmailMessageMetadata,
  DiscoveredContact,
} from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import type { GmailScanSkipCache } from '../../../../../src/plugins/gmail/services/GmailScanSkipCache';

function makeSkipCache(
  skipMap: Record<string, string> = {}
): GmailScanSkipCache {
  return {
    getSkipReason: (email: string) => skipMap[email] ?? null,
    markAsSkipped: vi.fn(),
    clear: vi.fn(),
  } as unknown as GmailScanSkipCache;
}

function makeCompanyService(
  extraction: null | {
    domain: string;
    company_name: string;
    confidence: number;
  } = null
) {
  return {
    extractCompanyFromEmail: vi.fn().mockReturnValue(extraction),
  };
}

function makeCtx(
  overrides: Partial<ContactExtractionContext> = {}
): ContactExtractionContext {
  return {
    userEmail: 'me@test.com',
    scanProgress: null,
    discoveredContacts: new Map<string, DiscoveredContact>(),
    skipCache: makeSkipCache(),
    companyExtractionService: makeCompanyService() as any,
    ...overrides,
  };
}

function makeMessage(
  headers: { name: string; value: string }[],
  internalDate = '1700000000000'
): GmailMessageMetadata {
  return { id: 'msg1', headers, internal_date: internalDate };
}

// ──────────────────────────────────────────────────────────────────────────────
// Story 38.3: directionality tracking
// ──────────────────────────────────────────────────────────────────────────────
describe('GmailContactExtractor — directionality (38.3)', () => {
  let ctx: ContactExtractionContext;

  beforeEach(() => {
    ctx = makeCtx();
  });

  it('initialises from_count=1, to_count=0 for a From header contact', async () => {
    const msg = makeMessage([{ name: 'From', value: 'alice@example.com' }]);

    await extractContactsFromMessage(msg, ctx);

    const contact = ctx.discoveredContacts.get('alice@example.com');
    expect(contact).toBeDefined();
    expect(contact!.from_count).toBe(1);
    expect(contact!.to_count).toBe(0);
  });

  it('initialises from_count=0, to_count=1 for a To header contact', async () => {
    const msg = makeMessage([{ name: 'To', value: 'bob@example.com' }]);

    await extractContactsFromMessage(msg, ctx);

    const contact = ctx.discoveredContacts.get('bob@example.com');
    expect(contact).toBeDefined();
    expect(contact!.from_count).toBe(0);
    expect(contact!.to_count).toBe(1);
  });

  it('initialises from_count=0, to_count=1 for a Cc header contact', async () => {
    const msg = makeMessage([{ name: 'Cc', value: 'carol@example.com' }]);

    await extractContactsFromMessage(msg, ctx);

    const contact = ctx.discoveredContacts.get('carol@example.com');
    expect(contact).toBeDefined();
    expect(contact!.from_count).toBe(0);
    expect(contact!.to_count).toBe(1);
  });

  it('increments from_count on second From encounter', async () => {
    const msg1 = makeMessage(
      [{ name: 'From', value: 'alice@example.com' }],
      '1700000000000'
    );
    const msg2 = makeMessage(
      [{ name: 'From', value: 'alice@example.com' }],
      '1700000001000'
    );

    await extractContactsFromMessage(msg1, ctx);
    await extractContactsFromMessage(msg2, ctx);

    const contact = ctx.discoveredContacts.get('alice@example.com');
    expect(contact!.from_count).toBe(2);
    expect(contact!.to_count).toBe(0);
  });

  it('increments to_count on second To encounter', async () => {
    const msg1 = makeMessage(
      [{ name: 'To', value: 'bob@example.com' }],
      '1700000000000'
    );
    const msg2 = makeMessage(
      [{ name: 'To', value: 'bob@example.com' }],
      '1700000001000'
    );

    await extractContactsFromMessage(msg1, ctx);
    await extractContactsFromMessage(msg2, ctx);

    const contact = ctx.discoveredContacts.get('bob@example.com');
    expect(contact!.to_count).toBe(2);
    expect(contact!.from_count).toBe(0);
  });

  it('tracks both directions independently for the same address', async () => {
    // alice sent us an email (From), then we replied (To)
    const inbound = makeMessage(
      [{ name: 'From', value: 'alice@example.com' }],
      '1700000000000'
    );
    const outbound = makeMessage(
      [{ name: 'To', value: 'alice@example.com' }],
      '1700000001000'
    );

    await extractContactsFromMessage(inbound, ctx);
    await extractContactsFromMessage(outbound, ctx);

    const contact = ctx.discoveredContacts.get('alice@example.com');
    expect(contact!.from_count).toBe(1);
    expect(contact!.to_count).toBe(1);
    expect(contact!.occurrence_count).toBe(2);
  });

  it('skips user own email and does not create contact', async () => {
    const msg = makeMessage([{ name: 'From', value: 'me@test.com' }]);
    await extractContactsFromMessage(msg, ctx);
    expect(ctx.discoveredContacts.size).toBe(0);
  });
});
