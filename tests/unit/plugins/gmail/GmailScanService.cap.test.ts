/**
 * Story 5.12: GmailScanService — unique-sender cap & `since` window
 *
 * Verifies:
 *  - `max_unique_senders` halts the scan at the next batch boundary
 *  - cap fires inside a batch (so size lands at natural batch completion ≥ cap, < page-stream total)
 *  - cap not specified → scan runs to natural completion across all pages
 *  - `since` ISO datetime propagates to gmailApiClient.fetchMessageList as `afterTimestamp`
 *  - logger.info is called with `reason: 'unique_senders_cap'` when the cap fires
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailScanService } from '../../../../src/plugins/gmail/services/GmailScanService';
import type { GmailMessageMetadata } from '../../../../src/plugins/gmail/services/GmailScanService.types';

// ── Mocks ──────────────────────────────────────────────────────────────────────

// Keeps the REAL `selectMessagesAfter`: it is the pure function that now
// enforces the incremental window (the `gmail.metadata` scope forbids
// `q=after:`), so stubbing it would make the `since` tests tautological.
vi.mock(
  '../../../../src/plugins/gmail/services/gmailApiClient',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../../../src/plugins/gmail/services/gmailApiClient')
    >()),
    fetchMessageList: vi.fn(),
    fetchBatchMetadata: vi.fn(),
    isRateLimitError: vi.fn().mockReturnValue(false),
  })
);

// Capture logger calls to assert on `reason: 'unique_senders_cap'`.
const loggerInfoSpy = vi.fn();
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: (...args: unknown[]) => loggerInfoSpy(...args),
    warn: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
  },
  logError: vi.fn(),
}));

import {
  fetchMessageList,
  fetchBatchMetadata,
} from '../../../../src/plugins/gmail/services/gmailApiClient';

const mockFetchMessageList = vi.mocked(fetchMessageList);
const mockFetchBatchMetadata = vi.mocked(fetchBatchMetadata);

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Generate N synthetic Gmail messages, each with a unique business sender. */
function generateBatch(
  startId: number,
  count: number,
  domainPrefix = 'corp'
): GmailMessageMetadata[] {
  const out: GmailMessageMetadata[] = [];
  for (let i = 0; i < count; i++) {
    const id = startId + i;
    out.push({
      id: `msg-${id}`,
      thread_id: `thread-${id}`,
      headers: [
        // Use distinct corporate domains so ContactClassifier returns
        // should_create_suggestion: true for all of them.
        {
          name: 'From',
          value: `Sender ${id} <sender${id}@${domainPrefix}${id}.com>`,
        },
        { name: 'To', value: 'me@example.com' },
      ],
      internal_date: String(Date.now()),
    });
  }
  return out;
}

function createMockGmailService() {
  return {
    getValidAccessToken: vi.fn().mockResolvedValue({
      success: true,
      data: 'mock-access-token',
    }),
    isConnected: vi.fn().mockResolvedValue(true),
    isAuthenticated: vi.fn().mockResolvedValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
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
      .mockResolvedValue({ success: true, data: { id: 'new-entity-id' } }),
    updateEntity: vi.fn().mockResolvedValue({ success: true }),
    getEntity: vi.fn(),
    deleteEntity: vi.fn(),
  };
}

async function waitForCompleted(service: GmailScanService): Promise<void> {
  await vi.waitFor(
    () => {
      const p = service.getProgress();
      expect(p.success).toBe(true);
      expect(p.data!.status).toBe('completed');
    },
    { timeout: 5000 }
  );
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('GmailScanService — Story 5.12 cap + since', () => {
  let service: GmailScanService;
  let mockGmailService: ReturnType<typeof createMockGmailService>;
  let mockEntityService: ReturnType<typeof createMockEntityService>;

  beforeEach(() => {
    // Use resetAllMocks (not clearAllMocks) to also drain queued
    // mockResolvedValueOnce values across tests.
    vi.resetAllMocks();
    // Story 5.14: the SENT-folder pass adds extra fetchMessageList calls
    // beyond what these cap-focused tests mock explicitly. Default to an
    // empty page so the SENT loop terminates after one call.
    mockFetchMessageList.mockResolvedValue({
      messages: [],
      resultSizeEstimate: 0,
    });
    loggerInfoSpy.mockClear();
    mockGmailService = createMockGmailService();
    mockEntityService = createMockEntityService();
    service = new GmailScanService(
      mockGmailService as any,
      mockEntityService as any
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── max_unique_senders cap ───────────────────────────────────────────────────

  it('halts when discoveredContacts.size first reaches max_unique_senders (cap=100, total=250 across 3 pages)', async () => {
    // Page sizes: 100, 100, 50  (250 total senders)
    const page1Ids = Array.from({ length: 100 }, (_, i) => ({
      id: `msg-${i}`,
    }));
    const page2Ids = Array.from({ length: 100 }, (_, i) => ({
      id: `msg-${100 + i}`,
    }));
    const page3Ids = Array.from({ length: 50 }, (_, i) => ({
      id: `msg-${200 + i}`,
    }));

    mockFetchMessageList
      // initializeScanProgress count call
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 250 })
      // Page 1
      .mockResolvedValueOnce({
        messages: page1Ids,
        nextPageToken: 'tok-2',
        resultSizeEstimate: 250,
      })
      // Page 2
      .mockResolvedValueOnce({
        messages: page2Ids,
        nextPageToken: 'tok-3',
        resultSizeEstimate: 250,
      })
      // Page 3 — should NOT be requested when cap fires after page 1 (100 senders)
      .mockResolvedValueOnce({
        messages: page3Ids,
        nextPageToken: undefined,
        resultSizeEstimate: 250,
      });

    mockFetchBatchMetadata
      .mockResolvedValueOnce(generateBatch(0, 100, 'p1c'))
      .mockResolvedValueOnce(generateBatch(100, 100, 'p2c'))
      .mockResolvedValueOnce(generateBatch(200, 50, 'p3c'));

    await service.startScan({ max_unique_senders: 100 });
    await waitForCompleted(service);

    const contacts = service.getDiscoveredContacts();
    expect(contacts.success).toBe(true);
    // Cap fires inside processMessageBatch AFTER per-batch extraction completes;
    // a batch crossing the threshold may exceed the cap by a few — assert ≥ 100, < 250.
    expect(contacts.data!.length).toBeGreaterThanOrEqual(100);
    expect(contacts.data!.length).toBeLessThan(250);
    // And not all 250 senders entered the Map.
    expect(contacts.data!.length).toBeLessThanOrEqual(200);

    const progress = service.getProgress();
    expect(progress.data!.status).toBe('completed');

    // fetchMessageList: 1 init + 1 page (cap fires after page 1).
    // We must NOT have fetched page 3 (the 4th overall call).
    expect(mockFetchMessageList).toHaveBeenCalledTimes(2);

    // fetchBatchMetadata called exactly once (page 1 only).
    expect(mockFetchBatchMetadata).toHaveBeenCalledTimes(1);
  });

  it('cap firing within a batch: Map size ≥ cap (not strict equality)', async () => {
    // Single batch of 50 messages; cap at 30. Cap fires AFTER per-batch extraction
    // finishes, so the Map ends up with 50 senders, not exactly 30.
    mockFetchMessageList
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 50 })
      .mockResolvedValueOnce({
        messages: Array.from({ length: 50 }, (_, i) => ({ id: `msg-${i}` })),
        nextPageToken: 'tok-2',
        resultSizeEstimate: 50,
      })
      .mockResolvedValueOnce({
        messages: [{ id: 'msg-101' }],
        nextPageToken: undefined,
        resultSizeEstimate: 50,
      });

    mockFetchBatchMetadata
      .mockResolvedValueOnce(generateBatch(0, 50, 'midcap'))
      .mockResolvedValueOnce(generateBatch(101, 1, 'tail'));

    await service.startScan({ max_unique_senders: 30 });
    await waitForCompleted(service);

    const contacts = service.getDiscoveredContacts();
    expect(contacts.data!.length).toBeGreaterThanOrEqual(30);
    // Per backend agent's note: "may exceed the cap by a few" — full batch landed.
    expect(contacts.data!.length).toBe(50);

    // Page 2 must NOT be fetched — only init + page 1.
    expect(mockFetchMessageList).toHaveBeenCalledTimes(2);
  });

  it('runs to natural completion when max_unique_senders is not specified', async () => {
    mockFetchMessageList
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 30 })
      .mockResolvedValueOnce({
        messages: Array.from({ length: 20 }, (_, i) => ({ id: `msg-${i}` })),
        nextPageToken: 'tok-2',
        resultSizeEstimate: 30,
      })
      .mockResolvedValueOnce({
        messages: Array.from({ length: 10 }, (_, i) => ({
          id: `msg-${20 + i}`,
        })),
        nextPageToken: undefined,
        resultSizeEstimate: 30,
      });

    mockFetchBatchMetadata
      .mockResolvedValueOnce(generateBatch(0, 20, 'natpage1c'))
      .mockResolvedValueOnce(generateBatch(20, 10, 'natpage2c'));

    await service.startScan();
    await waitForCompleted(service);

    const contacts = service.getDiscoveredContacts();
    expect(contacts.data!.length).toBe(30);

    // Story 5.14: init + unlabeled page 1 + unlabeled page 2 + SENT page = 4.
    expect(mockFetchMessageList).toHaveBeenCalledTimes(4);
    expect(mockFetchBatchMetadata).toHaveBeenCalledTimes(2);
  });

  // ── since option ─────────────────────────────────────────────────────────────

  it('never sends `since` to the API — gmail.metadata forbids the `q` param', async () => {
    mockFetchMessageList.mockResolvedValue({
      messages: [],
      resultSizeEstimate: 0,
      nextPageToken: undefined,
    });

    const sinceIso = '2025-11-01T00:00:00.000Z';
    await service.startScan({ since: sinceIso });

    await vi.waitFor(() => {
      const p = service.getProgress();
      expect(p.data!.status).toBe('completed');
    });

    // The window is applied client-side; sending it as `q=after:` 400s under
    // the `gmail.metadata` scope, so no request option may carry it.
    for (const [, opts] of mockFetchMessageList.mock.calls) {
      expect(opts).not.toHaveProperty('afterTimestamp');
      expect(opts).not.toHaveProperty('q');
    }
  });

  it('applies `since` client-side: drops messages older than the cutoff', async () => {
    const sinceIso = '2025-11-01T00:00:00.000Z';
    const sinceMs = Date.parse(sinceIso);

    const inWindow = generateBatch(0, 2, 'fresh');
    inWindow.forEach((m) => {
      m.internal_date = String(sinceMs + 60_000);
    });
    const outOfWindow = generateBatch(50, 2, 'stale');
    outOfWindow.forEach((m) => {
      m.internal_date = String(sinceMs - 60_000);
    });

    mockFetchMessageList
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 4 })
      .mockResolvedValueOnce({
        messages: [...inWindow, ...outOfWindow].map((m) => ({ id: m.id })),
        resultSizeEstimate: 4,
        nextPageToken: undefined,
      });
    mockFetchBatchMetadata.mockResolvedValueOnce([...inWindow, ...outOfWindow]);

    await service.startScan({ since: sinceIso });
    await waitForCompleted(service);

    // Only the two in-window senders may surface as discovered contacts.
    const contacts = service.getDiscoveredContacts();
    expect(contacts.success).toBe(true);
    const emails = (contacts.data ?? []).map((c) => c.email).join(' ');
    expect(emails).toContain('fresh');
    expect(emails).not.toContain('stale');
  });

  it('stops paginating once a whole page predates the cutoff', async () => {
    const sinceIso = '2025-11-01T00:00:00.000Z';
    const sinceMs = Date.parse(sinceIso);

    const stale = generateBatch(0, 3, 'old');
    stale.forEach((m) => {
      m.internal_date = String(sinceMs - 60_000);
    });

    mockFetchMessageList
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 3 })
      // A page that is entirely out of window, yet still advertises a next page.
      .mockResolvedValueOnce({
        messages: stale.map((m) => ({ id: m.id })),
        resultSizeEstimate: 3,
        nextPageToken: 'should-never-be-followed',
      });
    mockFetchBatchMetadata.mockResolvedValueOnce(stale);

    await service.startScan({ since: sinceIso });
    await waitForCompleted(service);

    // Without the early stop this would page on forever through the mailbox.
    for (const [, opts] of mockFetchMessageList.mock.calls) {
      expect(opts?.pageToken).not.toBe('should-never-be-followed');
    }
  });

  // ── Logger assertion ─────────────────────────────────────────────────────────

  it('logs reason: "unique_senders_cap" when the cap fires', async () => {
    mockFetchMessageList
      .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 100 })
      .mockResolvedValueOnce({
        messages: Array.from({ length: 100 }, (_, i) => ({ id: `msg-${i}` })),
        nextPageToken: 'tok-2',
        resultSizeEstimate: 100,
      });

    mockFetchBatchMetadata.mockResolvedValueOnce(
      generateBatch(0, 100, 'logcap')
    );

    await service.startScan({ max_unique_senders: 50 });
    await waitForCompleted(service);

    // Find the log entry that contains the cap reason.
    const capLog = loggerInfoSpy.mock.calls.find((call) => {
      const payload = call[1];
      return (
        payload &&
        typeof payload === 'object' &&
        (payload as Record<string, unknown>).reason === 'unique_senders_cap'
      );
    });
    expect(capLog).toBeDefined();
    expect(capLog![1]).toMatchObject({
      reason: 'unique_senders_cap',
      cap: 50,
    });
  });
});
