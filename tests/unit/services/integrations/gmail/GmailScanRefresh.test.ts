/**
 * Tests for Story 5.6: Refresh Gmail Import
 *
 * Covers:
 * - GmailScanSkipCache: duplicate detection cache build + getSkipReason
 * - shouldSkipEmail integration in GmailScanService
 * - Rate limit handling (handleBatchError)
 * - Incremental scanning (getLastScanTimestamp)
 * - finalizeScan and saveScanHistory
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Module mocks (hoisted) ─────────────────────────────────────────────

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
  logError: vi.fn(),
}));

vi.mock('../../../../../src/plugins/gmail/services/emailParser', () => ({
  parseEmailHeader: vi.fn((value: string) => {
    // Minimal RFC 2822 parser for tests
    const results: Array<{ email: string; name?: string }> = [];
    for (const part of value.split(',')) {
      const trimmed = part.trim();
      const angleMatch = /^"?([^"<>]*?)"?\s*<([^>]+)>$/.exec(trimmed);
      if (angleMatch) {
        const name = angleMatch[1]?.trim() || undefined;
        results.push({ email: angleMatch[2].toLowerCase(), name });
      } else if (/^[^@]+@[^@]+$/.test(trimmed)) {
        results.push({ email: trimmed.toLowerCase() });
      }
    }
    return results;
  }),
  isHumanEmail: vi.fn((email: string) => {
    const systemPrefixes = [
      'noreply@',
      'no-reply@',
      'donotreply@',
      'mailer-daemon@',
      'notifications@',
      'support@',
      'info@',
    ];
    return !systemPrefixes.some((p) => email.toLowerCase().startsWith(p));
  }),
  normalizeEmail: vi.fn((e: string) => e.toLowerCase()),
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

vi.mock(
  '../../../../../src/services/kg/integrations/CompanyExtractionService',
  () => {
    class MockCompanyExtractionService {
      extractCompanyFromEmail = vi.fn().mockReturnValue(null);
    }
    return { CompanyExtractionService: MockCompanyExtractionService };
  }
);

// ── Imports (after mocks) ───────────────────────────────────────────────

import { GmailScanService } from '../../../../../src/plugins/gmail/services/GmailScanService';
import { GmailScanSkipCache } from '../../../../../src/plugins/gmail/services/GmailScanSkipCache';
import { handleGmailBatchError } from '../../../../../src/plugins/gmail/services/GmailScanHelpers';
import type { GmailMessageMetadata } from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import { RATE_LIMIT_CONFIG } from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../../../src/services/kg/privacy/consentInterlock';
import {
  fetchMessageList,
  fetchBatchMetadata,
  isRateLimitError,
  isAuthError,
} from '../../../../../src/plugins/gmail/services/gmailApiClient';

const mockFetchMessageList = vi.mocked(fetchMessageList);
const mockFetchBatchMetadata = vi.mocked(fetchBatchMetadata);
const mockIsRateLimitError = vi.mocked(isRateLimitError);
const mockIsAuthError = vi.mocked(isAuthError);

// ── Helpers ─────────────────────────────────────────────────────────────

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
    createEntity: vi.fn().mockResolvedValue({
      success: true,
      data: { id: 'new-entity-id' },
    }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    getEntity: vi.fn(),
    deleteEntity: vi.fn(),
  };
}

function createMockGmailService() {
  return {
    getValidAccessToken: vi.fn().mockResolvedValue({
      success: true,
      data: 'mock-access-token',
    }),
  };
}

function createMockSuggestionRepo() {
  return {
    findWithOptions: vi.fn().mockResolvedValue([]),
  };
}

function createMockDbService() {
  const allFn = vi.fn().mockReturnValue([]);
  const runFn = vi.fn();
  const prepareFn = vi.fn().mockReturnValue({ all: allFn, run: runFn });
  return {
    // Top-level prepare for DatabaseService interface (used by GmailScanSkipCache)
    prepare: prepareFn,
    // Nested db.prepare for legacy (dbService as any).db access (used by saveScanHistory)
    db: {
      prepare: prepareFn,
    },
    _allFn: allFn,
    _runFn: runFn,
  };
}

function buildMetadata(
  id: string,
  headers: Array<{ name: string; value: string }>,
  internalDate?: string
): GmailMessageMetadata {
  return {
    id,
    thread_id: `thread-${id}`,
    headers,
    internal_date: internalDate ?? String(Date.now()),
  };
}

/**
 * Helper to set up a standard entity service mock for scan tests.
 * Call order for non-incremental scan:
 *   1. Integration lookup
 *   2. Email entities for skip cache
 *   3. storeLastScanTimestamp setting query
 */
function setupStandardEntityMocks(
  entityService: ReturnType<typeof createMockEntityService>
) {
  entityService.queryEntities
    .mockResolvedValueOnce({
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
    })
    .mockResolvedValueOnce({ success: true, data: { entities: [] } })
    .mockResolvedValueOnce({ success: true, data: { entities: [] } });
}

/**
 * Helper: start a scan and wait for it to reach a terminal status.
 * Returns the final progress status.
 */
async function waitForTerminalStatus(
  service: GmailScanService,
  timeoutMs = 5000
): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const p = service.getProgress();
    if (p.data && ['completed', 'cancelled', 'error'].includes(p.data.status)) {
      return p.data.status;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Scan did not reach terminal status within ${timeoutMs}ms`);
}

/**
 * Reset all mock functions to a clean state.
 * vi.clearAllMocks only clears call history; this also resets implementations.
 */
function resetAllMocks() {
  vi.clearAllMocks();
  // Reset fetchMessageList/fetchBatchMetadata/isRateLimitError to blank state
  mockFetchMessageList.mockReset();
  mockFetchBatchMetadata.mockReset();
  mockIsRateLimitError.mockReset();
  mockIsAuthError.mockReset();
  // Restore defaults
  mockIsRateLimitError.mockReturnValue(false);
  mockIsAuthError.mockReturnValue(false);
  // Story 5.14: the SENT-folder pass adds an extra fetchMessageList call
  // beyond what individual tests mock with mockResolvedValueOnce. Provide
  // an empty-page default so the SENT loop terminates cleanly when a test
  // hasn't queued a response for it — otherwise the scan throws and lands
  // in 'error' state.
  mockFetchMessageList.mockResolvedValue({
    messages: [],
    resultSizeEstimate: 0,
  });
}

// =====================================================================
// 1. GmailScanSkipCache
// =====================================================================

describe('GmailScanSkipCache', () => {
  let cache: GmailScanSkipCache;

  beforeEach(() => {
    vi.clearAllMocks();
    cache = new GmailScanSkipCache();
  });

  // ----- build() -----

  describe('build()', () => {
    it('loads emails from KG entities into the cache', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'alice@example.com' },
            },
            {
              id: 'e2',
              type: 'Email',
              properties: { address: 'bob@company.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(2);
      expect(cache.getSkipReason('alice@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('bob@company.com')).toBe('kg_contact');
    });

    it('loads pending suggestions into the cache', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const suggestionRepo = createMockSuggestionRepo();
      suggestionRepo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { email: 'pending@corp.com' }, status: 'pending' },
        { id: 's2', payload: { email: 'waiting@corp.com' }, status: 'pending' },
      ]);

      await cache.build(entityService as any, suggestionRepo as any, null);

      expect(cache.getSkipReason('pending@corp.com')).toBe(
        'pending_suggestion'
      );
      expect(cache.getSkipReason('waiting@corp.com')).toBe(
        'pending_suggestion'
      );
    });

    it('loads dismissed blocklist emails into the cache', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const dbService = createMockDbService();
      dbService._allFn.mockReturnValue([
        { email: 'blocked@spam.com' },
        { email: 'unwanted@ads.com' },
      ]);

      await cache.build(entityService as any, null, dbService as any);

      expect(cache.getSkipReason('blocked@spam.com')).toBe('blocklist');
      expect(cache.getSkipReason('unwanted@ads.com')).toBe('blocklist');
    });

    it('loads from all three sources in a single build call', async () => {
      const entityService = createMockEntityService();
      // entityService is the fallback — won't be called when dbService is present

      const suggestionRepo = createMockSuggestionRepo();
      suggestionRepo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { email: 'pending@corp.com' } },
      ]);

      const dbService = createMockDbService();
      // Differentiate SQL queries: KG emails query returns `address`, blocklist returns `email`
      dbService.prepare.mockImplementation((sql: string) => ({
        all: vi
          .fn()
          .mockReturnValue(
            sql.includes('has_email')
              ? [{ address: 'kg@example.com' }]
              : [{ email: 'blocked@spam.com' }]
          ),
        run: vi.fn(),
      }));

      await cache.build(
        entityService as any,
        suggestionRepo as any,
        dbService as any
      );

      expect(cache.size).toBe(3);
      expect(cache.getSkipReason('kg@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('pending@corp.com')).toBe(
        'pending_suggestion'
      );
      expect(cache.getSkipReason('blocked@spam.com')).toBe('blocklist');
    });

    it('clears previous cache data before rebuilding', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'old@example.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);
      expect(cache.size).toBe(1);

      // Rebuild with different data
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e2',
              type: 'Email',
              properties: { address: 'new@example.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);
      expect(cache.size).toBe(1);
      expect(cache.getSkipReason('old@example.com')).toBeNull();
      expect(cache.getSkipReason('new@example.com')).toBe('kg_contact');
    });

    it('handles empty data from all sources gracefully', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(0);
    });

    it('handles entityService query failure gracefully', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockRejectedValue(
        new Error('DB connection lost')
      );

      await cache.build(entityService as any, null, null);

      // Should not throw, cache should be empty (graceful degradation)
      expect(cache.size).toBe(0);
    });

    it('handles suggestion repo failure gracefully', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const suggestionRepo = createMockSuggestionRepo();
      suggestionRepo.findWithOptions.mockRejectedValue(
        new Error('Repo failure')
      );

      await cache.build(entityService as any, suggestionRepo as any, null);

      expect(cache.size).toBe(0);
    });

    it('handles blocklist DB failure gracefully', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const dbService = createMockDbService();
      dbService.db.prepare.mockImplementation(() => {
        throw new Error('Table does not exist');
      });

      await cache.build(entityService as any, null, dbService as any);

      expect(cache.size).toBe(0);
    });

    it('skips suggestion loading when repo is null', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(0);
    });

    it('skips blocklist loading when dbService is null', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(0);
    });

    it('skips entities whose address property is not a string', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            { id: 'e1', type: 'Email', properties: { address: 123 } },
            { id: 'e2', type: 'Email', properties: {} },
            { id: 'e3', type: 'Email', properties: { address: null } },
            {
              id: 'e4',
              type: 'Email',
              properties: { address: 'valid@test.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(1);
      expect(cache.getSkipReason('valid@test.com')).toBe('kg_contact');
    });

    it('skips suggestions whose payload has no email property', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const suggestionRepo = createMockSuggestionRepo();
      suggestionRepo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { name: 'John' } }, // No email
        { id: 's2', payload: null },
        { id: 's3', payload: { email: 42 } }, // Not a string
        { id: 's4', payload: { email: 'good@example.com' } },
      ]);

      await cache.build(entityService as any, suggestionRepo as any, null);

      expect(cache.size).toBe(1);
      expect(cache.getSkipReason('good@example.com')).toBe(
        'pending_suggestion'
      );
    });

    it('handles entityService returning success=false', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: false,
        error: 'Query failed',
      });

      await cache.build(entityService as any, null, null);

      expect(cache.size).toBe(0);
    });

    it('handles dbService with null db property', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const dbService = { db: null };

      await cache.build(entityService as any, null, dbService as any);

      expect(cache.size).toBe(0);
    });
  });

  // ----- getSkipReason() -----

  describe('getSkipReason()', () => {
    it('returns correct reason for KG contact email', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'alice@example.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.getSkipReason('alice@example.com')).toBe('kg_contact');
    });

    it('returns correct reason for pending suggestion email', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const suggestionRepo = createMockSuggestionRepo();
      suggestionRepo.findWithOptions.mockResolvedValue([
        { id: 's1', payload: { email: 'pending@corp.com' } },
      ]);

      await cache.build(entityService as any, suggestionRepo as any, null);

      expect(cache.getSkipReason('pending@corp.com')).toBe(
        'pending_suggestion'
      );
    });

    it('returns correct reason for blocklisted email', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const dbService = createMockDbService();
      dbService._allFn.mockReturnValue([{ email: 'blocked@spam.com' }]);

      await cache.build(entityService as any, null, dbService as any);

      expect(cache.getSkipReason('blocked@spam.com')).toBe('blocklist');
    });

    it('returns null for unknown emails', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      await cache.build(entityService as any, null, null);

      expect(cache.getSkipReason('unknown@example.com')).toBeNull();
    });

    it('returns null when cache has not been built', () => {
      expect(cache.getSkipReason('anything@example.com')).toBeNull();
    });

    it('performs case-insensitive matching', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'Alice@Example.COM' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);

      // Stored as lowercase, queried with various cases
      expect(cache.getSkipReason('alice@example.com')).toBe('kg_contact');
      expect(cache.getSkipReason('ALICE@EXAMPLE.COM')).toBe('kg_contact');
      expect(cache.getSkipReason('Alice@Example.COM')).toBe('kg_contact');
    });
  });

  // ----- clear() -----

  describe('clear()', () => {
    it('empties the cache', async () => {
      const entityService = createMockEntityService();
      entityService.queryEntities.mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'alice@example.com' },
            },
          ],
        },
      });

      await cache.build(entityService as any, null, null);
      expect(cache.size).toBe(1);

      cache.clear();
      expect(cache.size).toBe(0);
      expect(cache.getSkipReason('alice@example.com')).toBeNull();
    });
  });
});

// =====================================================================
// 2. shouldSkipEmail integration in GmailScanService
// =====================================================================

describe('GmailScanService - shouldSkipEmail integration', () => {
  let service: GmailScanService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockGmailService: ReturnType<typeof createMockGmailService>;

  beforeEach(() => {
    resetAllMocks();

    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  it("skips the user's own email address", async () => {
    setupStandardEntityMocks(mockEntityService);

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'me@example.com' },
        { name: 'To', value: 'Alice <alice@newcontact.com>' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    const emails = contacts.data!.map((c) => c.email);
    expect(emails).not.toContain('me@example.com');
    expect(emails).toContain('alice@newcontact.com');
  });

  it('skips non-human emails (noreply, system addresses)', async () => {
    setupStandardEntityMocks(mockEntityService);

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'noreply@service.com' },
        { name: 'To', value: 'me@example.com' },
        { name: 'Cc', value: 'Real Person <real@company.com>' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    const emails = contacts.data!.map((c) => c.email);
    expect(emails).not.toContain('noreply@service.com');
    expect(emails).toContain('real@company.com');
  });

  it('skips emails found in the skip cache (KG contacts)', async () => {
    mockEntityService.queryEntities
      .mockResolvedValueOnce({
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
      })
      // Skip cache loads existing KG email
      .mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'existing@known.com' },
            },
          ],
        },
      })
      // storeLastScanTimestamp
      .mockResolvedValueOnce({ success: true, data: { entities: [] } });

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'existing@known.com' },
        { name: 'To', value: 'me@example.com' },
        { name: 'Cc', value: 'Fresh <fresh@brand-new.com>' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    const emails = contacts.data!.map((c) => c.email);
    expect(emails).not.toContain('existing@known.com');
    expect(emails).toContain('fresh@brand-new.com');

    // duplicates_skipped should have been incremented
    const progress = service.getProgress();
    expect(progress.data!.duplicates_skipped).toBeGreaterThanOrEqual(1);
  });

  it('skips emails found in the skip cache (pending suggestions)', async () => {
    const suggestionRepo = createMockSuggestionRepo();
    suggestionRepo.findWithOptions.mockResolvedValue([
      { id: 's1', payload: { email: 'pending@already.com' } },
    ]);
    service.setDuplicateDetectionDeps({
      suggestionRepository: suggestionRepo as any,
    });

    setupStandardEntityMocks(mockEntityService);

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'pending@already.com' },
        { name: 'To', value: 'me@example.com' },
        { name: 'Cc', value: 'Brand New <new@contact.com>' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    const emails = contacts.data!.map((c) => c.email);
    expect(emails).not.toContain('pending@already.com');
    expect(emails).toContain('new@contact.com');
  });

  it('skips emails found in the skip cache (blocklist)', async () => {
    const dbService = createMockDbService();
    dbService._allFn.mockReturnValue([{ email: 'blocked@dismissed.com' }]);
    service.setDuplicateDetectionDeps({ dbService: dbService as any });

    setupStandardEntityMocks(mockEntityService);

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'blocked@dismissed.com' },
        { name: 'To', value: 'me@example.com' },
        { name: 'Cc', value: 'Fresh <fresh@new.com>' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    const emails = contacts.data!.map((c) => c.email);
    expect(emails).not.toContain('blocked@dismissed.com');
    expect(emails).toContain('fresh@new.com');
  });

  it('does NOT skip new, legitimate emails', async () => {
    setupStandardEntityMocks(mockEntityService);

    mockFetchMessageList
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce([
      buildMetadata('msg-1', [
        { name: 'From', value: 'New Person <newperson@legit.com>' },
        { name: 'To', value: 'me@example.com' },
      ]),
    ]);

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    expect(contacts.data!.length).toBe(1);
    expect(contacts.data![0].email).toBe('newperson@legit.com');
    expect(contacts.data![0].name).toBe('New Person');
  });

  it('exposes getSkipReason on the service level (delegates to cache)', async () => {
    mockEntityService.queryEntities
      .mockResolvedValueOnce({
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
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'e1',
              type: 'Email',
              properties: { address: 'cached@known.com' },
            },
          ],
        },
      })
      .mockResolvedValueOnce({ success: true, data: { entities: [] } });

    mockFetchMessageList.mockResolvedValue({
      messages: [],
      resultSizeEstimate: 0,
    });

    await service.startScan();
    const status = await waitForTerminalStatus(service);
    expect(status).toBe('completed');

    expect(service.getSkipReason('cached@known.com')).toBe('kg_contact');
    expect(service.getSkipReason('unknown@new.com')).toBeNull();
  });
});

// =====================================================================
// 3. Rate limit handling (handleBatchError) -- tested directly
// =====================================================================

describe('GmailScanService - Rate limit handling', () => {
  let service: GmailScanService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockGmailService: ReturnType<typeof createMockGmailService>;

  beforeEach(() => {
    resetAllMocks();

    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  describe('handleBatchError (direct)', () => {
    // Call the extracted helper directly to avoid background scan leakage
    function callHandleBatchError(
      svc: GmailScanService,
      error: unknown,
      retryCount: number
    ): Promise<boolean> {
      return handleGmailBatchError({
        error,
        retryCount,
        integrationId: 'integration-123',
        gmailService: (svc as any).gmailService,
        scanProgress: (svc as any).scanProgress,
        emitProgress: () => (svc as any).emitProgress(),
      });
    }

    // Fake timers so the real rate-limit backoff sleep
    // (RATE_LIMIT_CONFIG.initial_backoff_ms * multiplier^retryCount ms) never
    // elapses in wall-clock time. Retrying calls drain it via
    // vi.runAllTimersAsync().
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('returns false for non-rate-limit errors (does not retry)', async () => {
      mockIsRateLimitError.mockReturnValue(false);
      const error = new Error('Generic failure');

      const shouldRetry = await callHandleBatchError(service, error, 0);
      expect(shouldRetry).toBe(false);
    });

    it('returns true for rate-limit errors (retries with backoff)', async () => {
      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });

      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const retryPromise = callHandleBatchError(service, error, 0);
      await vi.runAllTimersAsync();
      const shouldRetry = await retryPromise;

      expect(shouldRetry).toBe(true);
      // Assert the SCHEDULED backoff instead of measuring wall-clock:
      // retryCount 0 → initial_backoff_ms * multiplier^0 = 1000ms.
      const backoffDelays = setTimeoutSpy.mock.calls
        .map((call) => call[1])
        .filter(
          (delay): delay is number => typeof delay === 'number' && delay > 0
        );
      expect(backoffDelays).toContain(RATE_LIMIT_CONFIG.initial_backoff_ms);
    });

    it('sets rate_limited and rate_limit_retry_in_seconds on progress', async () => {
      // Initialize progress so handleBatchError can update it
      (service as any).scanProgress = {
        status: 'scanning',
        total_emails: 100,
        scanned_emails: 50,
        discovered_contacts: 10,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
      };

      const progressCallback = vi.fn();
      service.onProgress(progressCallback);

      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });

      const settledPromise = callHandleBatchError(service, error, 0);
      await vi.runAllTimersAsync();
      await settledPromise;

      // Find the rate-limited progress update
      const rateLimitUpdate = progressCallback.mock.calls.find(
        (call: any[]) => call[0].rate_limited === true
      );
      expect(rateLimitUpdate).toBeDefined();
      expect(rateLimitUpdate![0].rate_limit_retry_in_seconds).toBeDefined();
      expect(
        rateLimitUpdate![0].rate_limit_retry_in_seconds
      ).toBeGreaterThanOrEqual(1);
    });

    it('clears rate_limited after backoff completes', async () => {
      (service as any).scanProgress = {
        status: 'scanning',
        total_emails: 100,
        scanned_emails: 50,
        discovered_contacts: 10,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
      };

      const progressCallback = vi.fn();
      service.onProgress(progressCallback);

      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });

      const settledPromise = callHandleBatchError(service, error, 0);
      await vi.runAllTimersAsync();
      await settledPromise;

      const allCalls = progressCallback.mock.calls.map((c: any[]) => c[0]);

      // First call should set rate_limited=true
      const rateLimitSetCalls = allCalls.filter(
        (p: any) => p.rate_limited === true
      );
      expect(rateLimitSetCalls.length).toBeGreaterThanOrEqual(1);

      // Second call should clear rate_limited=false
      const rateLimitClearedCalls = allCalls.filter(
        (p: any) => p.rate_limited === false
      );
      expect(rateLimitClearedCalls.length).toBeGreaterThanOrEqual(1);

      // Final progress should have rate_limited=false
      const lastCall = allCalls[allCalls.length - 1];
      expect(lastCall.rate_limited).toBe(false);
      expect(lastCall.rate_limit_retry_in_seconds).toBeUndefined();
    });

    it('applies exponential backoff based on retry count', async () => {
      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });

      // retryCount=1 should backoff 2000ms (initial * multiplier^1).
      // Assert the SCHEDULED delay under fake timers instead of measuring
      // wall-clock (flaky under load). Hardcoded 2000 keeps the multiplier
      // mutation-killable: a mutant that drops/changes multiplier^retryCount
      // would schedule a different delay.
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const backoffPromise = callHandleBatchError(service, error, 1);
      await vi.runAllTimersAsync();
      await backoffPromise;

      const backoffDelays = setTimeoutSpy.mock.calls
        .map((call) => call[1])
        .filter(
          (delay): delay is number => typeof delay === 'number' && delay > 0
        );
      expect(backoffDelays).toContain(2000);
    });

    it('throws after max_retries exceeded', async () => {
      mockIsRateLimitError.mockReturnValue(true);
      const error = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });

      await expect(
        callHandleBatchError(service, error, RATE_LIMIT_CONFIG.max_retries)
      ).rejects.toThrow('rate limit exceeded after maximum retries');
    });

    it('detects 401 auth errors and returns false (no retry)', async () => {
      mockIsRateLimitError.mockReturnValue(false);
      mockIsAuthError.mockReturnValue(true);

      (service as any).scanProgress = {
        status: 'scanning',
        total_emails: 100,
        scanned_emails: 50,
        discovered_contacts: 10,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
      };

      const authError = Object.assign(new Error('401 Unauthorized'), {
        status: 401,
      });

      const shouldRetry = await callHandleBatchError(service, authError, 0);
      expect(shouldRetry).toBe(false);

      // Should set error status on progress
      const progress = service.getProgress();
      expect(progress.data!.status).toBe('error');
      expect(progress.data!.error_message).toContain('Authentication expired');
    });

    // DW-178 — a consent refusal on the 401 refresh must surface its code.
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE] as const)(
      '401 + refresh refused with %s rejects with ConsentGatedError carrying that code',
      async (code) => {
        mockIsAuthError.mockReturnValue(true);
        (mockGmailService as any).refreshTokens = vi.fn().mockResolvedValue({
          success: false,
          error: 'Consent for Gmail is missing or has been withdrawn',
          code,
        });
        (service as any).scanProgress = {
          status: 'scanning',
          total_emails: 100,
          scanned_emails: 50,
          discovered_contacts: 10,
          duplicates_skipped: 0,
          started_at: new Date().toISOString(),
        };
        const authError = Object.assign(new Error('401 Unauthorized'), {
          status: 401,
        });

        const rejection = await callHandleBatchError(
          service,
          authError,
          0
        ).catch((e: unknown) => e);

        expect(rejection).toBeInstanceOf(ConsentGatedError);
        expect((rejection as ConsentGatedError).code).toBe(code);
        expect((rejection as Error).message).toBe(
          'Consent for Gmail is missing or has been withdrawn'
        );
        // The generic re-connect message is NOT written for a consent refusal.
        expect(service.getProgress().data!.error_message).toBeUndefined();
      }
    );

    it('401 + generic refresh failure still returns false with no error_code', async () => {
      mockIsAuthError.mockReturnValue(true);
      (mockGmailService as any).refreshTokens = vi.fn().mockResolvedValue({
        success: false,
        error: 'invalid_grant',
      });
      (service as any).scanProgress = {
        status: 'scanning',
        total_emails: 100,
        scanned_emails: 50,
        discovered_contacts: 10,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
      };
      const authError = Object.assign(new Error('401 Unauthorized'), {
        status: 401,
      });

      const shouldRetry = await callHandleBatchError(service, authError, 0);

      expect(shouldRetry).toBe(false);
      const progress = service.getProgress().data!;
      expect(progress.status).toBe('error');
      expect(progress.error_message).toContain('Authentication expired');
      expect(progress.error_code).toBeUndefined();
    });
  });

  describe('rate limit integration (full scan)', () => {
    // Fake timers so the in-scan rate-limit backoff sleep does not elapse in
    // wall-clock time. The background executeScan is driven to completion via
    // vi.runAllTimersAsync(), which flushes the mocked-IPC microtasks and
    // fires the single backoff timer.
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('detects 429 errors during scan and retries successfully', async () => {
      const progressCallback = vi.fn();
      service.onProgress(progressCallback);

      setupStandardEntityMocks(mockEntityService);

      // initializeScanProgress
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });

      // First processMessageBatch: rate limit error
      const rateLimitError = Object.assign(new Error('Rate limit exceeded'), {
        status: 429,
      });
      mockFetchMessageList.mockRejectedValueOnce(rateLimitError);

      // isRateLimitError returns true for 429 errors
      mockIsRateLimitError.mockImplementation((err) => {
        return (
          err instanceof Error &&
          ((err as any).status === 429 || err.message.includes('429'))
        );
      });

      // After backoff, the retry succeeds
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });
      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@example.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();
      // Drive the background executeScan (mocked IPC microtasks + the single
      // rate-limit backoff timer) to a terminal state under fake timers.
      await vi.runAllTimersAsync();
      const status = service.getProgress().data!.status;
      expect(status).toBe('completed');

      // Verify rate_limited was set in one of the progress updates
      const rateLimitedCalls = progressCallback.mock.calls.filter(
        (call: any[]) => call[0].rate_limited === true
      );
      expect(rateLimitedCalls.length).toBeGreaterThanOrEqual(1);
    });

    it('DW-178: consent revoked mid-scan — 401 + refused refresh ends with error_code', async () => {
      const progressCallback = vi.fn();
      service.onProgress(progressCallback);
      setupStandardEntityMocks(mockEntityService);
      (mockGmailService as any).refreshTokens = vi.fn().mockResolvedValue({
        success: false,
        error: 'Consent for Gmail is missing or has been withdrawn',
        code: CONSENT_REQUIRED_CODE,
      });

      // initializeScanProgress
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });
      // First batch: 401
      const authError = Object.assign(new Error('401 Unauthorized'), {
        status: 401,
      });
      mockFetchMessageList.mockRejectedValueOnce(authError);
      mockIsAuthError.mockImplementation((err) => err === authError);

      await service.startScan();
      await vi.runAllTimersAsync();

      const progress = service.getProgress().data!;
      expect(progress.status).toBe('error');
      expect(progress.error_code).toBe(CONSENT_REQUIRED_CODE);
      const lastEmitted =
        progressCallback.mock.calls[progressCallback.mock.calls.length - 1][0];
      expect(lastEmitted.status).toBe('error');
      expect(lastEmitted.error_code).toBe(CONSENT_REQUIRED_CODE);
      expect((mockGmailService as any).refreshTokens).toHaveBeenCalledWith(
        'integration-123'
      );
    });

    it('DW-178: the background catch maps a ConsentGatedError onto error_code', async () => {
      // Bypass executeScan's own catch so only the startScan background
      // `.catch` handles the rejection.
      setupStandardEntityMocks(mockEntityService);
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });
      (service as any).executeScan = vi
        .fn()
        .mockRejectedValue(
          new ConsentGatedError(
            CONSENT_UNAVAILABLE_CODE,
            'Could not verify consent for Gmail'
          )
        );

      await service.startScan();
      await vi.runAllTimersAsync();

      const progress = service.getProgress().data!;
      expect(progress.status).toBe('error');
      expect(progress.error_message).toBe('Could not verify consent for Gmail');
      expect(progress.error_code).toBe(CONSENT_UNAVAILABLE_CODE);
    });

    it('DW-178: the background catch fails the registered activity', async () => {
      const registry = {
        registerActivity: vi.fn().mockReturnValue({ id: 'act-1' }),
        updateActivity: vi.fn(),
        failActivity: vi.fn(),
      };
      service.setActivityRegistry(registry as any);
      setupStandardEntityMocks(mockEntityService);
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });
      (service as any).executeScan = vi
        .fn()
        .mockRejectedValue(
          new ConsentGatedError(
            CONSENT_REQUIRED_CODE,
            'Consent for Gmail is missing or has been withdrawn'
          )
        );

      await service.startScan();
      await vi.runAllTimersAsync();

      expect(registry.failActivity).toHaveBeenCalledTimes(1);
      // DW-280 — the consent code reaches the activity record.
      expect(registry.failActivity).toHaveBeenCalledWith(
        'act-1',
        'Consent for Gmail is missing or has been withdrawn',
        CONSENT_REQUIRED_CODE
      );
    });

    it('DW-280: a non-consent failure fails the activity without a code', async () => {
      const registry = {
        registerActivity: vi.fn().mockReturnValue({ id: 'act-1' }),
        updateActivity: vi.fn(),
        failActivity: vi.fn(),
      };
      service.setActivityRegistry(registry as any);
      setupStandardEntityMocks(mockEntityService);
      mockFetchMessageList.mockResolvedValueOnce({
        messages: [{ id: 'msg-1' }],
        resultSizeEstimate: 1,
      });
      (service as any).executeScan = vi
        .fn()
        .mockRejectedValue(new Error('Gmail API quota exceeded'));

      await service.startScan();
      await vi.runAllTimersAsync();

      expect(registry.failActivity).toHaveBeenCalledWith(
        'act-1',
        'Gmail API quota exceeded',
        undefined
      );
    });
  });
});

// =====================================================================
// 4. Incremental scanning
// =====================================================================

describe('GmailScanService - Incremental scanning', () => {
  let service: GmailScanService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockGmailService: ReturnType<typeof createMockGmailService>;

  beforeEach(() => {
    resetAllMocks();

    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  describe('getLastScanTimestamp', () => {
    it('returns stored timestamp from Setting entity', async () => {
      const timestamp = '2026-02-01T12:00:00.000Z';
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'setting-1',
              type: 'Setting',
              properties: {
                key: 'gmail_last_scan_at',
                value: timestamp,
              },
            },
          ],
        },
      });

      const result = await service.getLastScanTimestamp();
      expect(result).toBe(timestamp);

      expect(mockEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Setting',
        properties: { key: 'gmail_last_scan_at' },
      });
    });

    it('returns null when no Setting entity exists', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [] },
      });

      const result = await service.getLastScanTimestamp();
      expect(result).toBeNull();
    });

    it('returns null when query returns success=false', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: false,
        error: 'Query failed',
      });

      const result = await service.getLastScanTimestamp();
      expect(result).toBeNull();
    });

    it('returns null when query throws an error', async () => {
      mockEntityService.queryEntities.mockRejectedValueOnce(
        new Error('DB error')
      );

      const result = await service.getLastScanTimestamp();
      expect(result).toBeNull();
    });

    it('returns null when setting entity has no value property', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'setting-1',
              type: 'Setting',
              properties: { key: 'gmail_last_scan_at' },
            },
          ],
        },
      });

      const result = await service.getLastScanTimestamp();
      expect(result).toBeNull();
    });
  });

  describe('startScan with incremental=true', () => {
    it('queries for the last scan timestamp before scanning', async () => {
      const lastScanAt = '2026-01-15T08:30:00.000Z';

      // incremental=true call order:
      // 1. Integration lookup (startScan)
      // 2. getLastScanTimestamp Setting query (executeScan)
      // 3. Email entities for skip cache (skipCache.build)
      // 4. storeLastScanTimestamp Setting query (finalize)
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            entities: [
              {
                id: 'setting-1',
                type: 'Setting',
                properties: { key: 'gmail_last_scan_at', value: lastScanAt },
              },
            ],
          },
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } });

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan({ incremental: true });
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // Verify a Setting query was made for the timestamp
      const settingQuery = mockEntityService.queryEntities.mock.calls.find(
        (call) =>
          call[0]?.type === 'Setting' &&
          call[0]?.properties?.key === 'gmail_last_scan_at'
      );
      expect(settingQuery).toBeDefined();
    });

    it('passes afterTimestamp to fetchMessageList', async () => {
      const lastScanAt = '2026-01-15T08:30:00.000Z';

      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            entities: [
              {
                id: 'setting-1',
                type: 'Setting',
                properties: { key: 'gmail_last_scan_at', value: lastScanAt },
              },
            ],
          },
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } });

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan({ incremental: true });
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // The incremental cutoff must NOT reach the API: `gmail.metadata`
      // rejects `q` outright, so it is applied client-side on `internalDate`
      // instead (see selectMessagesAfter). Guarding the wire shape here is
      // what stops the 400 from being reintroduced.
      const fetchCalls = mockFetchMessageList.mock.calls;
      expect(fetchCalls.length).toBeGreaterThan(0);
      for (const call of fetchCalls) {
        expect(call[1] ?? {}).not.toHaveProperty('afterTimestamp');
        expect(call[1] ?? {}).not.toHaveProperty('q');
      }
      expect(JSON.stringify(fetchCalls)).not.toContain(lastScanAt);
    });

    it('does NOT pass afterTimestamp when incremental=false', async () => {
      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan({ incremental: false });
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // No call may carry a cutoff — full scans have none, and the option no
      // longer exists on the request at all.
      const fetchCalls = mockFetchMessageList.mock.calls;
      for (const call of fetchCalls) {
        expect(call[1] ?? {}).not.toHaveProperty('afterTimestamp');
      }
    });
  });
});

// =====================================================================
// 5. finalizeScan and saveScanHistory
// =====================================================================

describe('GmailScanService - finalizeScan and saveScanHistory', () => {
  let service: GmailScanService;
  let mockEntityService: ReturnType<typeof createMockEntityService>;
  let mockGmailService: ReturnType<typeof createMockGmailService>;

  beforeEach(() => {
    resetAllMocks();

    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  describe('saveScanHistory', () => {
    it('inserts a record into gmail_scan_history table', async () => {
      const dbService = createMockDbService();
      service.setDuplicateDetectionDeps({ dbService: dbService as any });

      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // The db.prepare should have been called with the INSERT statement
      expect(dbService.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO gmail_scan_history')
      );
      // And the statement's run() should have been called with scan parameters
      expect(dbService._runFn).toHaveBeenCalledWith(
        expect.any(String), // started_at
        expect.any(String), // completed_at
        expect.any(Number), // emails_scanned
        expect.any(Number), // contacts_discovered
        expect.any(Number), // contacts_skipped_duplicate
        'completed' // status
      );
    });

    it('handles missing dbService gracefully (no crash)', async () => {
      // Do NOT set dbService -- it remains null
      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      // Should complete without errors even with no dbService
      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');
    });

    it('handles DB insert failure gracefully (logs, does not throw)', async () => {
      const dbService = createMockDbService();
      dbService.db.prepare.mockImplementation((sql: string) => {
        if (typeof sql === 'string' && sql.includes('gmail_scan_history')) {
          throw new Error('table does not exist');
        }
        return { all: vi.fn().mockReturnValue([]), run: vi.fn() };
      });
      service.setDuplicateDetectionDeps({ dbService: dbService as any });

      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      // Should still complete (the error is caught internally)
      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');
    });
  });

  describe('finalizeScan - timestamp storage', () => {
    it('stores last scan timestamp on successful completion', async () => {
      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // Should have created a new Setting entity with the timestamp
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Setting',
        expect.objectContaining({
          key: 'gmail_last_scan_at',
          category: 'gmail_scan',
          value: expect.any(String),
        })
      );
    });

    it('updates existing Setting entity if one already exists', async () => {
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        // skip cache Email entities
        .mockResolvedValueOnce({ success: true, data: { entities: [] } })
        // storeLastScanTimestamp: existing setting found
        .mockResolvedValueOnce({
          success: true,
          data: {
            entities: [
              {
                id: 'setting-existing',
                type: 'Setting',
                properties: {
                  key: 'gmail_last_scan_at',
                  value: '2026-01-01T00:00:00.000Z',
                },
              },
            ],
          },
        });

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      // Should update the existing entity instead of creating a new one
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'setting-existing',
        expect.objectContaining({ value: expect.any(String) })
      );
      // Should NOT have created a new one
      expect(mockEntityService.createEntity).not.toHaveBeenCalledWith(
        'Setting',
        expect.objectContaining({ key: 'gmail_last_scan_at' })
      );
    });

    it('does NOT store timestamp when scan is cancelled', async () => {
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } });

      // Return many messages so the scan loop continues
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 100,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 100,
          nextPageToken: 'page2',
        });

      // Make fetchBatchMetadata slow to give time for cancel
      mockFetchBatchMetadata.mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 100));
        return [
          buildMetadata('msg-1', [
            { name: 'From', value: 'alice@example.com' },
            { name: 'To', value: 'me@example.com' },
          ]),
        ];
      });

      await service.startScan();

      // Wait for scanning to begin, then cancel
      await new Promise((r) => setTimeout(r, 50));
      await service.cancelScan();

      const status = await waitForTerminalStatus(service, 5000);
      expect(status).toBe('cancelled');

      // createEntity should NOT have been called with the timestamp setting
      const timestampCalls = mockEntityService.createEntity.mock.calls.filter(
        (call) => call[0] === 'Setting' && call[1]?.key === 'gmail_last_scan_at'
      );
      expect(timestampCalls.length).toBe(0);
    });

    it('handles timestamp storage failure gracefully', async () => {
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } })
        // storeLastScanTimestamp: query itself throws
        .mockRejectedValueOnce(new Error('DB write failure'));

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      // Should still complete (timestamp storage failure is non-fatal)
      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');
    });
  });

  describe('finalizeScan - progress status', () => {
    it('sets status to completed after successful scan', async () => {
      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      const progress = service.getProgress();
      expect(progress.data!.status).toBe('completed');
    });

    it('sets discovered_contacts count in finalized progress', async () => {
      setupStandardEntityMocks(mockEntityService);

      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 1,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 1,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@newcompany.com>' },
          { name: 'To', value: 'me@example.com' },
          { name: 'Cc', value: 'Bob <bob@otherplace.com>' },
        ]),
      ]);

      await service.startScan();
      const status = await waitForTerminalStatus(service);
      expect(status).toBe('completed');

      const progress = service.getProgress();
      expect(progress.data!.discovered_contacts).toBe(2);
    });

    it('calls saveScanHistory even when scan is cancelled', async () => {
      const dbService = createMockDbService();
      service.setDuplicateDetectionDeps({ dbService: dbService as any });

      mockEntityService.queryEntities
        .mockResolvedValueOnce({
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
        })
        .mockResolvedValueOnce({ success: true, data: { entities: [] } });

      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 100,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 100,
          nextPageToken: 'page2',
        });

      // Slow batch metadata to give cancel time
      mockFetchBatchMetadata.mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 100));
        return [
          buildMetadata('msg-1', [
            { name: 'From', value: 'alice@example.com' },
            { name: 'To', value: 'me@example.com' },
          ]),
        ];
      });

      await service.startScan();
      await new Promise((r) => setTimeout(r, 50));
      await service.cancelScan();

      const status = await waitForTerminalStatus(service, 5000);
      expect(status).toBe('cancelled');

      // Wait a bit for the finalizeScan to complete (it runs after cancel flag is set)
      await new Promise((r) => setTimeout(r, 200));

      // saveScanHistory should still be called on cancel
      const prepareCalls = dbService.db.prepare.mock.calls;
      const historyInsert = prepareCalls.find(
        (call: any[]) =>
          typeof call[0] === 'string' && call[0].includes('gmail_scan_history')
      );
      expect(historyInsert).toBeDefined();
    });
  });
});

// =====================================================================
// 6. setDuplicateDetectionDeps
// =====================================================================

describe('GmailScanService - setDuplicateDetectionDeps', () => {
  it('accepts both suggestionRepository and dbService', () => {
    const mockGmailService = createMockGmailService();
    const mockEntityService = createMockEntityService();
    const service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );

    const suggestionRepo = createMockSuggestionRepo();
    const dbService = createMockDbService();

    expect(() =>
      service.setDuplicateDetectionDeps({
        suggestionRepository: suggestionRepo as any,
        dbService: dbService as any,
      })
    ).not.toThrow();
  });

  it('accepts partial deps (only suggestionRepository)', () => {
    const mockGmailService = createMockGmailService();
    const mockEntityService = createMockEntityService();
    const service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );

    const suggestionRepo = createMockSuggestionRepo();
    expect(() =>
      service.setDuplicateDetectionDeps({
        suggestionRepository: suggestionRepo as any,
      })
    ).not.toThrow();
  });

  it('accepts partial deps (only dbService)', () => {
    const mockGmailService = createMockGmailService();
    const mockEntityService = createMockEntityService();
    const service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );

    const dbService = createMockDbService();
    expect(() =>
      service.setDuplicateDetectionDeps({ dbService: dbService as any })
    ).not.toThrow();
  });
});
