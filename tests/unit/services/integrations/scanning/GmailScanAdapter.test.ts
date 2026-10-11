/**
 * Tests for GmailScanAdapter
 * Story 5.9 Task 5: GmailScanAdapter conformance & Task 8.4
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
  logError: vi.fn(),
}));

// Real `selectMessagesAfter` — it enforces the incremental window client-side
// now that `gmail.metadata` forbids `q=after:`; stubbing it would hide that.
vi.mock(
  '../../../../../src/plugins/gmail/services/gmailApiClient',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../../../../src/plugins/gmail/services/gmailApiClient')
    >()),
    fetchMessageList: vi.fn(),
    fetchBatchMetadata: vi.fn(),
    isRateLimitError: vi.fn().mockReturnValue(false),
    isAuthError: vi.fn().mockReturnValue(false),
  })
);

vi.mock('../../../../../src/plugins/gmail/services/emailParser', () => ({
  parseEmailHeader: vi.fn((value: string) => {
    // Minimal RFC 2822 parser for tests
    const parts = value.split(',').map((p) => p.trim());
    return parts.map((part) => {
      // "Name" <email> or Name <email>
      const angleMatch = part.match(/"?([^"<]*)"?\s*<([^>]+)>/);
      if (angleMatch) {
        return {
          email: angleMatch[2].trim(),
          name: angleMatch[1]?.trim() || undefined,
        };
      }
      // Bare email address
      return { email: part.trim(), name: undefined };
    });
  }),
  isHumanEmail: vi.fn((email: string) => {
    const systemPrefixes = [
      'noreply',
      'no-reply',
      'mailer-daemon',
      'postmaster',
    ];
    const lower = email.toLowerCase();
    return !systemPrefixes.some((p) => lower.startsWith(p));
  }),
  normalizeEmail: vi.fn((e: string) => e.toLowerCase()),
}));

import { GmailScanAdapter } from '../../../../../src/plugins/gmail/scanning/GmailScanAdapter';
import {
  fetchMessageList,
  fetchBatchMetadata,
  isRateLimitError,
  isAuthError,
} from '../../../../../src/plugins/gmail/services/gmailApiClient';
import type { GmailMessageMetadata } from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import {
  ConsentGatedError,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../../src/services/kg/privacy/consentInterlock';

const mockFetchMessageList = vi.mocked(fetchMessageList);
const mockFetchBatchMetadata = vi.mocked(fetchBatchMetadata);
const mockIsRateLimitError = vi.mocked(isRateLimitError);
const mockIsAuthError = vi.mocked(isAuthError);

function createMockGmailService() {
  return {
    getValidAccessToken: vi.fn().mockResolvedValue({
      success: true,
      data: 'mock-access-token',
    }),
    refreshTokens: vi.fn().mockResolvedValue({ success: true }),
    isConnected: vi.fn().mockResolvedValue(true),
  };
}

function createMockEntityService() {
  return {
    queryEntities: vi.fn().mockResolvedValue({
      success: true,
      data: {
        entities: [
          {
            id: 'integration-123',
            type: 'Integration',
            properties: {
              provider: 'gmail',
              status: 'connected',
              user_email: 'me@example.com',
            },
          },
        ],
      },
    }),
    createEntity: vi
      .fn()
      .mockResolvedValue({ success: true, data: { id: 'new-id' } }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
  };
}

function buildMetadata(
  id: string,
  headers: Array<{ name: string; value: string }>
): GmailMessageMetadata {
  return {
    id,
    thread_id: `thread-${id}`,
    headers,
    internal_date: String(Date.now()),
  };
}

describe('GmailScanAdapter', () => {
  let adapter: GmailScanAdapter;
  let mockGmailService: ReturnType<typeof createMockGmailService>;
  let mockEntityService: ReturnType<typeof createMockEntityService>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    adapter = new GmailScanAdapter(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  describe('source_id and source_context', () => {
    it('has correct source identifiers', () => {
      expect(adapter.source_id).toBe('gmail');
      expect(adapter.source_context).toBe('gmail_scan');
    });
  });

  describe('isReady()', () => {
    it('returns true when Gmail integration exists', async () => {
      expect(await adapter.isReady()).toBe(true);
    });

    it('returns false when no integration found', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });
      expect(await adapter.isReady()).toBe(false);
    });

    it('returns false on query failure', async () => {
      mockEntityService.queryEntities.mockRejectedValue(new Error('DB error'));
      expect(await adapter.isReady()).toBe(false);
    });
  });

  describe('getUserIdentifier()', () => {
    it('returns user email after isReady()', async () => {
      await adapter.isReady();
      expect(await adapter.getUserIdentifier()).toBe('me@example.com');
    });

    it('returns null before isReady()', async () => {
      expect(await adapter.getUserIdentifier()).toBeNull();
    });
  });

  describe('fetchPage()', () => {
    it('fetches message list and batch metadata', async () => {
      await adapter.isReady();

      mockFetchMessageList.mockResolvedValue({
        messages: [{ id: 'msg1' }, { id: 'msg2' }],
        nextPageToken: 'page2',
        resultSizeEstimate: 100,
      });

      const meta1 = buildMetadata('msg1', [
        { name: 'From', value: 'alice@test.com' },
      ]);
      const meta2 = buildMetadata('msg2', [
        { name: 'From', value: 'bob@test.com' },
      ]);
      mockFetchBatchMetadata.mockResolvedValue([meta1, meta2]);

      const page = await adapter.fetchPage(undefined, undefined);

      expect(page.items).toHaveLength(2);
      expect(page.next_page_token).toBe('page2');
      expect(page.total_estimate).toBe(100);
    });

    it('returns empty page when no messages', async () => {
      await adapter.isReady();
      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      const page = await adapter.fetchPage();
      expect(page.items).toHaveLength(0);
    });

    it('throws if not ready', async () => {
      await expect(adapter.fetchPage()).rejects.toThrow('not ready');
    });
  });

  describe('extractContacts()', () => {
    it('extracts contacts from message headers', () => {
      const items: GmailMessageMetadata[] = [
        buildMetadata('1', [
          { name: 'From', value: 'Alice <alice@corp.com>' },
          { name: 'To', value: 'bob@corp.com' },
        ]),
      ];

      const contacts = adapter.extractContacts(items);
      expect(contacts.length).toBeGreaterThanOrEqual(2);

      const emails = contacts.map((c) => c.email);
      expect(emails).toContain('alice@corp.com');
      expect(emails).toContain('bob@corp.com');
    });

    it('deduplicates within a page', () => {
      const items: GmailMessageMetadata[] = [
        buildMetadata('1', [{ name: 'From', value: 'alice@corp.com' }]),
        buildMetadata('2', [{ name: 'From', value: 'alice@corp.com' }]),
      ];

      const contacts = adapter.extractContacts(items);
      const aliceContacts = contacts.filter(
        (c) => c.email === 'alice@corp.com'
      );
      expect(aliceContacts).toHaveLength(1);
      expect(aliceContacts[0].occurrence_count).toBe(2);
    });

    it('filters system emails', () => {
      const items: GmailMessageMetadata[] = [
        buildMetadata('1', [
          { name: 'From', value: 'noreply@system.com' },
          { name: 'To', value: 'real@person.com' },
        ]),
      ];

      const contacts = adapter.extractContacts(items);
      const emails = contacts.map((c) => c.email);
      expect(emails).not.toContain('noreply@system.com');
      expect(emails).toContain('real@person.com');
    });
  });

  describe('classifyError()', () => {
    it('classifies 401 as auth_expired', () => {
      mockIsAuthError.mockReturnValue(true);
      const error = Object.assign(new Error('Unauthorized'), { status: 401 });
      expect(adapter.classifyError(error)).toBe('auth_expired');
      mockIsAuthError.mockReturnValue(false);
    });

    it('classifies rate limit as rate_limited', () => {
      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit'), { status: 429 });
      expect(adapter.classifyError(error)).toBe('rate_limited');
      mockIsRateLimitError.mockReturnValue(false);
    });

    it('classifies unknown errors as fatal', () => {
      mockIsAuthError.mockReturnValue(false);
      mockIsRateLimitError.mockReturnValue(false);
      expect(adapter.classifyError(new Error('unknown'))).toBe('fatal');
    });

    it('preserves a consent refusal category', () => {
      const error = new ConsentGatedError(
        CONSENT_UNAVAILABLE_CODE,
        'Consent store unavailable'
      );

      expect(adapter.classifyError(error)).toBe(CONSENT_UNAVAILABLE_CODE);
    });
  });

  describe('refreshAuth()', () => {
    it('delegates to gmailService.refreshTokens', async () => {
      await adapter.isReady();
      const result = await adapter.refreshAuth();
      expect(result).toBe(true);
      expect(mockGmailService.refreshTokens).toHaveBeenCalledWith(
        'integration-123'
      );
    });

    it('returns false if not ready', async () => {
      expect(await adapter.refreshAuth()).toBe(false);
    });
  });

  describe('getLastScanTimestamp()', () => {
    it('returns null when no timestamp exists', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });
      const ts = await adapter.getLastScanTimestamp();
      expect(ts).toBeNull();
    });

    it('returns timestamp from Setting entity', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'setting-1',
              type: 'Setting',
              properties: {
                key: 'gmail_last_scan_at',
                value: '2026-01-15T00:00:00Z',
              },
            },
          ],
        },
      });
      const ts = await adapter.getLastScanTimestamp();
      expect(ts).toBe('2026-01-15T00:00:00Z');
    });
  });

  describe('storeLastScanTimestamp()', () => {
    it('creates or updates Setting entity', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });
      await adapter.storeLastScanTimestamp();
      expect(mockEntityService.createEntity).toHaveBeenCalled();
    });
  });
});
