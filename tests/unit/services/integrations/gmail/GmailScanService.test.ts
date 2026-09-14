/**
 * Tests for GmailScanService
 * Story 5.2: Discover Contacts from Gmail
 * Story 5.3: Extract Companies from Gmail Data (company extraction integration)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailScanService } from '../../../../../src/plugins/gmail/services/GmailScanService';
import type { GmailMessageMetadata } from '../../../../../src/plugins/gmail/services/GmailScanService.types';
import { CONSENT_REQUIRED_CODE } from '../../../../../src/services/kg/privacy/consentInterlock';

// Mock the gmailApiClient module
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
  })
);

import {
  fetchMessageList,
  fetchBatchMetadata,
} from '../../../../../src/plugins/gmail/services/gmailApiClient';

const mockFetchMessageList = vi.mocked(fetchMessageList);
const mockFetchBatchMetadata = vi.mocked(fetchBatchMetadata);

/**
 * Create a mock GmailService with required methods
 */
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

/**
 * Create a mock EntityService
 */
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

/**
 * Build mock metadata for a message
 */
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

describe('GmailScanService', () => {
  let service: GmailScanService;
  let mockGmailService: ReturnType<typeof createMockGmailService>;
  let mockEntityService: ReturnType<typeof createMockEntityService>;

  beforeEach(() => {
    vi.clearAllMocks();
    // Story 5.14: scan now makes additional fetchMessageList calls
    // (Sent-folder size estimate + explicit SENT pass). Provide a safe
    // empty-page default so tests that explicitly mock only the first N
    // calls don't trip undefined returns on the trailing calls.
    mockFetchMessageList.mockResolvedValue({
      messages: [],
      resultSizeEstimate: 0,
    });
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

  describe('startScan', () => {
    it('returns error if Gmail is not connected', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [] },
      });

      const result = await service.startScan();
      expect(result.success).toBe(false);
      expect(result.error).toContain('not connected');
    });

    it('returns error if a scan is already in progress', async () => {
      // Make fetchMessageList hang so the first scan stays in progress
      mockFetchMessageList.mockImplementation(
        () =>
          new Promise(() => {
            /* never resolves */
          })
      );

      const firstResult = await service.startScan();
      expect(firstResult.success).toBe(true);

      // Second scan should be rejected because the lock is held
      const secondResult = await service.startScan();
      expect(secondResult.success).toBe(false);
      expect(secondResult.error).toContain('already in progress');
    });

    it('initializes progress with scanning status', async () => {
      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      const result = await service.startScan();
      expect(result.success).toBe(true);

      await vi.waitFor(() => {
        const progress = service.getProgress();
        expect(progress.success).toBe(true);
      });
    });

    it('queries for connected Gmail integration', async () => {
      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();
      await new Promise((r) => setTimeout(r, 50));

      expect(mockEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });
    });
  });

  describe('cancelScan', () => {
    it('returns error if no scan is in progress', async () => {
      const result = await service.cancelScan();
      expect(result.success).toBe(false);
      expect(result.error).toContain('No scan');
    });
  });

  describe('getProgress', () => {
    it('returns idle status when no scan has run', () => {
      const result = service.getProgress();
      expect(result.success).toBe(true);
      expect(result.data!.status).toBe('idle');
      expect(result.data!.total_emails).toBe(0);
      expect(result.data!.scanned_emails).toBe(0);
      expect(result.data!.discovered_contacts).toBe(0);
    });

    it('preserves the consent refusal code in asynchronous scan progress', async () => {
      mockGmailService.getValidAccessToken.mockResolvedValue({
        success: false,
        error: 'Gmail consent required',
        code: CONSENT_REQUIRED_CODE,
      });

      await service.startScan();

      await vi.waitFor(() => {
        expect(service.getProgress().data?.status).toBe('error');
      });
      expect(service.getProgress().data?.error_code).toBe(
        CONSENT_REQUIRED_CODE
      );
    });
  });

  describe('getDiscoveredContacts', () => {
    it('returns empty array before any scan', () => {
      const result = service.getDiscoveredContacts();
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('contact extraction from email headers', () => {
    it('discovers contacts from scanned emails', async () => {
      // First call: initializeScanProgress (count estimate)
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 2,
        })
        // Second call: processMessageBatch
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }, { id: 'msg-2' }],
          resultSizeEstimate: 2,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@example.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
        buildMetadata('msg-2', [
          { name: 'From', value: 'Bob <bob@example.com>' },
          { name: 'To', value: 'me@example.com' },
          { name: 'Cc', value: 'alice@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.success).toBe(true);
      expect(contacts.data!.length).toBe(2);

      const emails = contacts.data!.map((c) => c.email).sort();
      expect(emails).toEqual(['alice@example.com', 'bob@example.com']);
    });

    it('deduplicates contacts by email address', async () => {
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 2,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }, { id: 'msg-2' }],
          resultSizeEstimate: 2,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@example.com>' },
        ]),
        buildMetadata('msg-2', [
          { name: 'From', value: 'Alice <alice@example.com>' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('alice@example.com');
      expect(contacts.data![0].occurrence_count).toBe(2);
    });

    it('excludes the users own email address', async () => {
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
          { name: 'To', value: 'Alice <alice@example.com>' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('alice@example.com');
    });

    it('excludes system/noreply email addresses', async () => {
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
          { name: 'Cc', value: 'alice@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('alice@example.com');
    });
  });

  describe('privacy compliance', () => {
    it('only requests metadata format (fetchMessageList + fetchBatchMetadata called)', async () => {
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
        buildMetadata('msg-1', [{ name: 'From', value: 'alice@example.com' }]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      // Verify the API client functions were called (they use metadata format internally)
      expect(mockFetchMessageList).toHaveBeenCalled();
      expect(mockFetchBatchMetadata).toHaveBeenCalledWith(
        'mock-access-token',
        ['msg-1'],
        expect.any(Function)
      );
    });
  });

  describe('SENT-folder pass (Story 5.14)', () => {
    it('runs an explicit SENT pass and populates to_count from sent messages', async () => {
      // Sequence of fetchMessageList calls under the new flow:
      //   1. unlabeled size estimate (resultSizeEstimate only)
      //   2. unlabeled page          → returns 1 message (inbox-style)
      //   3. SENT page               → returns 1 message (sent-style)
      mockFetchMessageList
        .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 10 })
        .mockResolvedValueOnce({
          messages: [{ id: 'inbox-1' }],
          resultSizeEstimate: 10,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'sent-1' }],
          resultSizeEstimate: 5,
        });

      mockFetchBatchMetadata
        .mockResolvedValueOnce([
          buildMetadata('inbox-1', [
            { name: 'From', value: 'bob@example.com' },
            { name: 'To', value: 'me@example.com' },
          ]),
        ])
        .mockResolvedValueOnce([
          buildMetadata('sent-1', [
            { name: 'From', value: 'me@example.com' },
            { name: 'To', value: 'bob@example.com' },
          ]),
        ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      // The SENT pass must have asked for labelIds=['SENT'] at least once.
      const labelIdsSeen = mockFetchMessageList.mock.calls
        .map((args) => args[1]?.labelIds)
        .filter((v): v is string[] => Array.isArray(v));
      expect(labelIdsSeen).toContainEqual(['SENT']);

      // Bob should have BOTH from_count (inbox sighting) AND to_count (sent
      // sighting). Before Story 5.14, to_count would have stayed 0 because
      // the unlabeled pass alone often misses the user's outgoing mail.
      const contacts = service.getDiscoveredContacts();
      const bob = contacts.data!.find((c) => c.email === 'bob@example.com');
      expect(bob).toBeDefined();
      expect(bob!.from_count).toBe(1);
      expect(bob!.to_count).toBe(1);
    });

    it('skips a SENT message that was already processed in the unlabeled pass', async () => {
      // Same message ID surfaces in BOTH passes. Without dedup, bob's
      // to_count would be 2; with dedup it must stay at 1.
      const shared = buildMetadata('shared-1', [
        { name: 'From', value: 'me@example.com' },
        { name: 'To', value: 'bob@example.com' },
      ]);

      mockFetchMessageList
        .mockResolvedValueOnce({ messages: [], resultSizeEstimate: 1 })
        .mockResolvedValueOnce({
          messages: [{ id: 'shared-1' }],
          resultSizeEstimate: 1,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'shared-1' }],
          resultSizeEstimate: 1,
        });

      mockFetchBatchMetadata
        .mockResolvedValueOnce([shared])
        .mockResolvedValueOnce([shared]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      const bob = contacts.data!.find((c) => c.email === 'bob@example.com');
      expect(bob).toBeDefined();
      expect(bob!.to_count).toBe(1);
      expect(bob!.occurrence_count).toBe(1);
    });
  });

  describe('progress tracking', () => {
    it('calls progress callback during scan', async () => {
      const progressCallback = vi.fn();
      service.onProgress(progressCallback);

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
        buildMetadata('msg-1', [{ name: 'From', value: 'alice@example.com' }]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      expect(progressCallback).toHaveBeenCalled();
      const lastCall =
        progressCallback.mock.calls[progressCallback.mock.calls.length - 1][0];
      expect(lastCall.status).toBe('completed');
    });
  });

  describe('incremental scanning', () => {
    it('queries for last scan timestamp when incremental=true', async () => {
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

      await service.startScan({ incremental: true });

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(['completed', 'scanning']).toContain(progress.data!.status);
        },
        { timeout: 3000 }
      );

      const settingQuery = mockEntityService.queryEntities.mock.calls.find(
        (call) =>
          call[0]?.type === 'Setting' &&
          call[0]?.properties?.key === 'gmail_last_scan_at'
      );
      expect(settingQuery).toBeDefined();
    });
  });

  describe('last scan timestamp storage', () => {
    it('stores last scan timestamp after successful scan', async () => {
      mockEntityService.queryEntities
        // 1st call: Integration query in startScan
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
        // 2nd call: skipCache.build() queries Email entities
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [] },
        })
        // 3rd call: storeLastScanTimestamp checks for existing Setting
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [] },
        });

      mockFetchMessageList.mockResolvedValue({
        messages: [],
        resultSizeEstimate: 0,
      });

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Setting',
        expect.objectContaining({
          key: 'gmail_last_scan_at',
          category: 'gmail_scan',
        })
      );
    });
  });

  // Story 5.3: Company extraction integration tests
  describe('company extraction from email domains (Story 5.3)', () => {
    it('extracts company from corporate email contacts', async () => {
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
          { name: 'From', value: 'John Doe <john@acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].company).toBeDefined();
      expect(contacts.data![0].company!.domain).toBe('acme.com');
      expect(contacts.data![0].company!.company_name).toBe('Acme');
      expect(contacts.data![0].company!.confidence).toBeGreaterThan(0);
    });

    it('does not extract company from public email providers (AC #4)', async () => {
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
          { name: 'From', value: 'Alice <alice@gmail.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = service.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].company).toBeUndefined();
    });

    it('tracks discovered companies count in progress', async () => {
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 2,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }, { id: 'msg-2' }],
          resultSizeEstimate: 2,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
        buildMetadata('msg-2', [
          { name: 'From', value: 'Bob <bob@other-corp.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const progress = service.getProgress();
      expect(progress.data!.discovered_companies).toBe(2);
    });

    it('returns company summary grouped by domain', async () => {
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 3,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }, { id: 'msg-2' }, { id: 'msg-3' }],
          resultSizeEstimate: 3,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
        buildMetadata('msg-2', [
          { name: 'From', value: 'Bob <bob@acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
        buildMetadata('msg-3', [
          { name: 'From', value: 'Carol <carol@other-corp.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const summary = service.getCompanySummary();
      expect(summary.success).toBe(true);
      expect(summary.data!.length).toBe(2);

      // Sorted by contact_count descending
      expect(summary.data![0].domain).toBe('acme.com');
      expect(summary.data![0].contact_count).toBe(2);
      expect(summary.data![1].domain).toBe('other-corp.com');
      expect(summary.data![1].contact_count).toBe(1);
    });

    it('handles subdomain emails by grouping to base domain', async () => {
      mockFetchMessageList
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }],
          resultSizeEstimate: 2,
        })
        .mockResolvedValueOnce({
          messages: [{ id: 'msg-1' }, { id: 'msg-2' }],
          resultSizeEstimate: 2,
        });

      mockFetchBatchMetadata.mockResolvedValueOnce([
        buildMetadata('msg-1', [
          { name: 'From', value: 'Alice <alice@sales.acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
        buildMetadata('msg-2', [
          { name: 'From', value: 'Bob <bob@hr.acme.com>' },
          { name: 'To', value: 'me@example.com' },
        ]),
      ]);

      await service.startScan();

      await vi.waitFor(
        () => {
          const progress = service.getProgress();
          expect(progress.data!.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const summary = service.getCompanySummary();
      expect(summary.data!.length).toBe(1);
      expect(summary.data![0].domain).toBe('acme.com');
      expect(summary.data![0].contact_count).toBe(2);
    });
  });
});
