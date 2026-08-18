/**
 * Story 5.12: Gmail onboarding lite-scan — end-to-end against a mocked
 * Gmail API returning 250 distinct senders across multiple pages.
 *
 * Verifies:
 *  - discoveredContacts.size ≥ 100, < 250 (cap honored, may overshoot
 *    by a batch's natural completion).
 *  - noise_filtered counter > 0 when test data includes noise senders.
 *  - Final progress event has status='completed'.
 *  - fetchMessageList called fewer times than full pagination would
 *    require (cap halts paging early).
 *
 * @vitest-environment node
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailScanService } from '../../../src/plugins/gmail/services/GmailScanService';
import type {
  GmailMessageMetadata,
  ScanProgress,
} from '../../../src/plugins/gmail/services/GmailScanService.types';

// ── gmailApiClient mock — synthetic 250-sender corpus ────────────────────────

// Real `selectMessagesAfter` — it enforces the incremental window client-side
// now that `gmail.metadata` forbids `q=after:`; stubbing it would hide that.
vi.mock(
  '../../../src/plugins/gmail/services/gmailApiClient',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../../src/plugins/gmail/services/gmailApiClient')
    >()),
    fetchMessageList: vi.fn(),
    fetchBatchMetadata: vi.fn(),
    isRateLimitError: vi.fn().mockReturnValue(false),
  })
);

import {
  fetchMessageList,
  fetchBatchMetadata,
} from '../../../src/plugins/gmail/services/gmailApiClient';

const mockFetchMessageList = vi.mocked(fetchMessageList);
const mockFetchBatchMetadata = vi.mocked(fetchBatchMetadata);

// ── Helpers ──────────────────────────────────────────────────────────────────

const PAGE_SIZE = 100;
const TOTAL_SENDERS = 250;

/**
 * Build the synthetic corpus: 250 messages with mostly unique business senders,
 * salted with a handful of role-based prefixes (notifications/newsletter)
 * to exercise the inline classifier filter.
 */
function buildCorpus(): GmailMessageMetadata[] {
  const out: GmailMessageMetadata[] = [];
  for (let i = 0; i < TOTAL_SENDERS; i++) {
    let from: string;
    if (i % 25 === 0) {
      // Every 25th message uses a role-based prefix → classifier drops it.
      from = `notifications@noisecorp${i}.com`;
    } else if (i % 25 === 1) {
      from = `newsletter@spamcorp${i}.com`;
    } else {
      from = `Sender ${i} <sender${i}@biz${i}.com>`;
    }
    out.push({
      id: `msg-${i}`,
      thread_id: `thread-${i}`,
      headers: [
        { name: 'From', value: from },
        { name: 'To', value: 'me@example.com' },
      ],
      internal_date: String(Date.now() - i * 1000),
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

/** Wire fetchMessageList to paginate the corpus 100-per-page. */
function wirePagination(corpus: GmailMessageMetadata[]): void {
  // First call is `initializeScanProgress` — no messages, just a count.
  mockFetchMessageList.mockImplementationOnce(async () => ({
    messages: [],
    resultSizeEstimate: corpus.length,
    nextPageToken: undefined,
  }));

  const totalPages = Math.ceil(corpus.length / PAGE_SIZE);
  for (let p = 0; p < totalPages; p++) {
    const slice = corpus.slice(p * PAGE_SIZE, (p + 1) * PAGE_SIZE);
    const ids = slice.map((m) => ({ id: m.id }));
    const isLast = p === totalPages - 1;
    mockFetchMessageList.mockImplementationOnce(async () => ({
      messages: ids,
      resultSizeEstimate: corpus.length,
      nextPageToken: isLast ? undefined : `page-${p + 1}`,
    }));
  }

  // fetchBatchMetadata — return the metadata for the requested ID list.
  mockFetchBatchMetadata.mockImplementation(
    async (_token: string, ids: string[]) => {
      const idSet = new Set(ids);
      return corpus.filter((m) => idSet.has(m.id));
    }
  );
}

async function waitForFinalProgress(
  service: GmailScanService
): Promise<ScanProgress> {
  await vi.waitFor(
    () => {
      const p = service.getProgress();
      expect(p.success).toBe(true);
      expect(['completed', 'cancelled', 'error']).toContain(p.data!.status);
    },
    { timeout: 10000 }
  );
  return service.getProgress().data!;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('Story 5.12 integration — onboarding quick scan against mocked Gmail API', () => {
  let service: GmailScanService;

  beforeEach(() => {
    vi.resetAllMocks();
    const corpus = buildCorpus();
    wirePagination(corpus);
    service = new GmailScanService(
      createMockGmailService() as any,
      createMockEntityService() as any
    );
  });

  it('caps the scan at ~100 unique senders and flips to completed', async () => {
    const sixMonthsAgoIso = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 30 * 6
    ).toISOString();

    const start = await service.startScan({
      since: sixMonthsAgoIso,
      max_unique_senders: 100,
    });
    expect(start.success).toBe(true);

    const final = await waitForFinalProgress(service);
    expect(final.status).toBe('completed');

    const contacts = service.getDiscoveredContacts();
    expect(contacts.success).toBe(true);
    expect(contacts.data!.length).toBeGreaterThanOrEqual(100);
    expect(contacts.data!.length).toBeLessThan(TOTAL_SENDERS);
  });

  it('records noise_filtered > 0 when the corpus contains role-based senders', async () => {
    const sixMonthsAgoIso = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 30 * 6
    ).toISOString();

    await service.startScan({
      since: sixMonthsAgoIso,
      max_unique_senders: 100,
    });
    const final = await waitForFinalProgress(service);

    expect(final.noise_filtered).toBeDefined();
    expect(final.noise_filtered!).toBeGreaterThan(0);
  });

  it('halts paging early — fetchMessageList called fewer times than full pagination', async () => {
    const sixMonthsAgoIso = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 30 * 6
    ).toISOString();

    await service.startScan({
      since: sixMonthsAgoIso,
      max_unique_senders: 100,
    });
    await waitForFinalProgress(service);

    // Full pagination would require 1 (init) + 3 (pages) = 4 calls.
    // With cap=100 the cap fires after page 1, so we expect ≤ 3 calls.
    expect(mockFetchMessageList).toHaveBeenCalled();
    expect(mockFetchMessageList.mock.calls.length).toBeLessThan(4);
  });

  it('applies `since` client-side, never as a list-request parameter', async () => {
    const sinceIso = '2025-09-01T00:00:00.000Z';

    await service.startScan({ since: sinceIso, max_unique_senders: 100 });
    await waitForFinalProgress(service);

    // `gmail.metadata` forbids `q=after:`, so the cutoff must never ride along
    // on the list request — it is applied to the metadata via
    // `selectMessagesAfter` instead.
    const calls = mockFetchMessageList.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    for (const [, opts] of calls) {
      expect(opts).not.toHaveProperty('afterTimestamp');
      expect(opts).not.toHaveProperty('q');
    }
  });

  it('drops senders older than `since` instead of discovering them', async () => {
    // The corpus is stamped "now", so a cutoff in the future puts every
    // message out of window — nothing may be discovered.
    const futureIso = new Date(Date.now() + 60_000).toISOString();

    await service.startScan({ since: futureIso, max_unique_senders: 100 });
    await waitForFinalProgress(service);

    const contacts = service.getDiscoveredContacts();
    expect(contacts.success).toBe(true);
    expect(contacts.data).toEqual([]);
  });
});
