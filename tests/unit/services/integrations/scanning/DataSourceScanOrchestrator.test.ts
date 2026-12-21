/**
 * Tests for DataSourceScanOrchestrator
 * Story 5.9 Task 2: Implement DataSourceScanOrchestrator
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
  logError: vi.fn(),
}));

import { DataSourceScanOrchestrator } from '../../../../../src/services/kg/integrations/scanning/DataSourceScanOrchestrator';
import type {
  DataSourceScanAdapter,
  ScanPage,
} from '../../../../../src/services/kg/integrations/scanning/DataSourceScanAdapter';
import type { DiscoveredContact } from '../../../../../src/services/kg/integrations/GmailScanService.types';
import {
  ConsentGatedError,
  CONSENT_REQUIRED_CODE,
} from '../../../../../src/services/kg/privacy/consentInterlock';

/** Create a mock adapter with sensible defaults */
function createMockAdapter(
  overrides: Partial<DataSourceScanAdapter<string>> = {}
): DataSourceScanAdapter<string> {
  return {
    source_id: 'test',
    source_context: 'test_scan',
    isReady: vi.fn().mockResolvedValue(true),
    getUserIdentifier: vi.fn().mockResolvedValue('user@test.com'),
    fetchPage: vi
      .fn()
      .mockResolvedValue({ items: [], next_page_token: undefined }),
    extractContacts: vi.fn().mockReturnValue([]),
    classifyError: vi.fn().mockReturnValue('fatal'),
    refreshAuth: vi.fn().mockResolvedValue(false),
    getLastScanTimestamp: vi.fn().mockResolvedValue(null),
    storeLastScanTimestamp: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeContact(email: string): DiscoveredContact {
  return {
    email,
    first_seen_at: '2026-01-01',
    last_seen_at: '2026-01-01',
    occurrence_count: 1,
  };
}

/** Create a mock ScanSkipCache */
function createMockSkipCache() {
  return {
    build: vi.fn().mockResolvedValue(undefined),
    getSkipReason: vi.fn().mockReturnValue(null),
    clear: vi.fn(),
    size: 0,
  };
}

/** Create a mock DatabaseService */
function createMockDbService() {
  const mockStmt = {
    run: vi.fn(),
    all: vi.fn().mockReturnValue([]),
    get: vi.fn(),
  };
  return {
    prepare: vi.fn().mockReturnValue(mockStmt),
    db: { prepare: vi.fn().mockReturnValue(mockStmt) },
  };
}

describe('DataSourceScanOrchestrator', () => {
  let orchestrator: DataSourceScanOrchestrator;
  let mockAdapter: DataSourceScanAdapter<string>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAdapter = createMockAdapter();
    orchestrator = new DataSourceScanOrchestrator(mockAdapter);
  });

  describe('startScan()', () => {
    it('returns error if adapter is not ready', async () => {
      mockAdapter = createMockAdapter({
        isReady: vi.fn().mockResolvedValue(false),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      const result = await orchestrator.startScan();
      expect(result.success).toBe(false);
      expect(result.error).toContain('not ready');
    });

    it('returns error if scan already in progress', async () => {
      // Start a scan that takes a while (fetchPage returns items with next_page_token)
      const slowAdapter = createMockAdapter({
        fetchPage: vi.fn().mockImplementation(async () => {
          await new Promise((r) => setTimeout(r, 500));
          return { items: [] };
        }),
      });
      const orch = new DataSourceScanOrchestrator(slowAdapter);

      // Start first scan (runs in background)
      orch.startScan();
      // Small delay to let the scan start
      await new Promise((r) => setTimeout(r, 10));

      // Second start should fail
      const result = await orch.startScan();
      expect(result.success).toBe(false);
      expect(result.error).toContain('already in progress');
    });

    it('starts scan successfully and returns', async () => {
      const result = await orchestrator.startScan();
      expect(result.success).toBe(true);
    });

    it('calls getUserIdentifier to get self-email', async () => {
      await orchestrator.startScan();
      // Wait for background scan
      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(['completed', 'idle']).toContain(progress.data?.status);
        },
        { timeout: 2000 }
      );

      expect(mockAdapter.getUserIdentifier).toHaveBeenCalled();
    });

    it('drives full lifecycle: fetchPage → extractContacts → finalize', async () => {
      const page1: ScanPage<string> = {
        items: ['msg1', 'msg2'],
        next_page_token: 'page2',
        total_estimate: 4,
      };
      const page2: ScanPage<string> = {
        items: ['msg3', 'msg4'],
      };

      const fetchPage = vi
        .fn()
        .mockResolvedValueOnce(page1)
        .mockResolvedValueOnce(page2);

      const extractContacts = vi
        .fn()
        .mockReturnValueOnce([
          makeContact('a@test.com'),
          makeContact('b@test.com'),
        ])
        .mockReturnValueOnce([makeContact('c@test.com')]);

      mockAdapter = createMockAdapter({ fetchPage, extractContacts });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      expect(fetchPage).toHaveBeenCalledTimes(2);
      expect(extractContacts).toHaveBeenCalledTimes(2);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data).toHaveLength(3);

      expect(mockAdapter.storeLastScanTimestamp).toHaveBeenCalled();
    });
  });

  describe('cancelScan()', () => {
    it('cancels a running scan', async () => {
      const slowAdapter = createMockAdapter({
        fetchPage: vi.fn().mockImplementation(async () => {
          await new Promise((r) => setTimeout(r, 200));
          return { items: ['msg'], next_page_token: 'next' };
        }),
        extractContacts: vi.fn().mockReturnValue([]),
      });
      const orch = new DataSourceScanOrchestrator(slowAdapter);

      orch.startScan();
      await new Promise((r) => setTimeout(r, 50));

      const result = await orch.cancelScan();
      expect(result.success).toBe(true);

      await vi.waitFor(
        () => {
          const progress = orch.getProgress();
          expect(progress.data?.status).toBe('cancelled');
        },
        { timeout: 2000 }
      );
    });

    it('returns error if no scan is running', async () => {
      const result = await orchestrator.cancelScan();
      expect(result.success).toBe(false);
    });
  });

  describe('error classification dispatch', () => {
    it('retries on retriable errors with backoff', async () => {
      let callCount = 0;
      const fetchPage = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('transient');
        return { items: [] };
      });

      mockAdapter = createMockAdapter({
        fetchPage,
        classifyError: vi.fn().mockReturnValue('retriable'),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter, {
        initial_backoff_ms: 10,
        max_backoff_ms: 50,
      });

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 5000 }
      );

      expect(fetchPage).toHaveBeenCalledTimes(2);
    });

    it('calls refreshAuth on auth_expired then retries', async () => {
      let callCount = 0;
      const fetchPage = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('401');
        return { items: [] };
      });

      mockAdapter = createMockAdapter({
        fetchPage,
        classifyError: vi.fn().mockReturnValue('auth_expired'),
        refreshAuth: vi.fn().mockResolvedValue(true),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 5000 }
      );

      expect(mockAdapter.refreshAuth).toHaveBeenCalled();
      expect(fetchPage).toHaveBeenCalledTimes(2);
    });

    it('aborts on fatal error', async () => {
      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockRejectedValue(new Error('fatal crash')),
        classifyError: vi.fn().mockReturnValue('fatal'),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('error');
        },
        { timeout: 3000 }
      );

      expect(orchestrator.getProgress().data?.error_message).toContain(
        'fatal crash'
      );
    });

    it('preserves consent refusal codes in progress', async () => {
      const error = new ConsentGatedError(
        CONSENT_REQUIRED_CODE,
        'Consent required'
      );
      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockRejectedValue(error),
        classifyError: vi.fn().mockReturnValue(CONSENT_REQUIRED_CODE),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(() => {
        expect(orchestrator.getProgress().data?.status).toBe('error');
      });
      expect(orchestrator.getProgress().data?.error_code).toBe(
        CONSENT_REQUIRED_CODE
      );
    });

    // DW-280 — the consent code reaches the activity record.
    it.each([
      [
        'a consent refusal',
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'Consent required'),
        CONSENT_REQUIRED_CODE,
      ],
      ['any other error', new Error('fatal crash'), undefined],
    ])(
      'fails the registered activity with the code for %s',
      async (_label, error, expectedCode) => {
        const registry = {
          registerActivity: vi.fn().mockReturnValue({ id: 'act-1' }),
          updateActivity: vi.fn(),
          failActivity: vi.fn(),
          completeActivity: vi.fn(),
          cancelActivity: vi.fn(),
        };
        mockAdapter = createMockAdapter({
          fetchPage: vi.fn().mockRejectedValue(error),
          classifyError: vi.fn().mockReturnValue('fatal'),
        });
        orchestrator = new DataSourceScanOrchestrator(mockAdapter);
        orchestrator.setActivityRegistry(registry as any);

        await orchestrator.startScan();

        await vi.waitFor(() => {
          expect(registry.failActivity).toHaveBeenCalledTimes(1);
        });
        expect(registry.failActivity).toHaveBeenCalledWith(
          'act-1',
          error.message,
          expectedCode
        );
      }
    );

    it('applies backoff on rate_limited errors', async () => {
      let callCount = 0;
      const fetchPage = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) throw new Error('429');
        return { items: [] };
      });

      mockAdapter = createMockAdapter({
        fetchPage,
        classifyError: vi.fn().mockReturnValue('rate_limited'),
      });
      // Use very small backoff for test speed
      orchestrator = new DataSourceScanOrchestrator(mockAdapter, {
        initial_backoff_ms: 10,
        max_backoff_ms: 50,
      });

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 5000 }
      );

      expect(fetchPage).toHaveBeenCalledTimes(2);
    });

    it('aborts after max retries for retriable errors', async () => {
      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockRejectedValue(new Error('always fails')),
        classifyError: vi.fn().mockReturnValue('retriable'),
      });
      // Use very small backoff and few retries for speed
      orchestrator = new DataSourceScanOrchestrator(mockAdapter, {
        max_retries: 2,
        initial_backoff_ms: 10,
        max_backoff_ms: 20,
      });

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('error');
        },
        { timeout: 5000 }
      );

      expect(orchestrator.getProgress().data?.error_message).toBeDefined();
    });

    it('aborts when refreshAuth fails on auth_expired', async () => {
      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockRejectedValue(new Error('401')),
        classifyError: vi.fn().mockReturnValue('auth_expired'),
        refreshAuth: vi.fn().mockResolvedValue(false),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('error');
        },
        { timeout: 3000 }
      );
    });
  });

  describe('progress emission', () => {
    it('emits progress with rate calculation', async () => {
      const progressUpdates: any[] = [];

      const page: ScanPage<string> = {
        items: ['msg1', 'msg2'],
        total_estimate: 2,
      };

      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockResolvedValueOnce(page),
        extractContacts: vi.fn().mockReturnValue([makeContact('a@t.com')]),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);
      orchestrator.onProgress((p) => progressUpdates.push({ ...p }));

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      // Should have at least scanning and completed status
      const statuses = progressUpdates.map((p) => p.status);
      expect(statuses).toContain('scanning');
      expect(statuses).toContain('completed');
    });
  });

  describe('getProgress()', () => {
    it('returns idle when no scan has started', () => {
      const progress = orchestrator.getProgress();
      expect(progress.success).toBe(true);
      expect(progress.data?.status).toBe('idle');
    });
  });

  describe('getDiscoveredContacts()', () => {
    it('returns empty array before scan', () => {
      const result = orchestrator.getDiscoveredContacts();
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('returns contacts sorted by occurrence_count', async () => {
      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockResolvedValueOnce({
          items: ['msg'],
          total_estimate: 1,
        }),
        extractContacts: vi.fn().mockReturnValue([
          { ...makeContact('rare@t.com'), occurrence_count: 1 },
          { ...makeContact('common@t.com'), occurrence_count: 10 },
          { ...makeContact('mid@t.com'), occurrence_count: 5 },
        ]),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data![0].email).toBe('common@t.com');
      expect(contacts.data![1].email).toBe('mid@t.com');
      expect(contacts.data![2].email).toBe('rare@t.com');
    });
  });

  describe('incremental scanning', () => {
    it('passes after_timestamp from adapter to fetchPage', async () => {
      mockAdapter = createMockAdapter({
        getLastScanTimestamp: vi.fn().mockResolvedValue('2026-01-15T00:00:00Z'),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan({ incremental: true });

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(['completed', 'idle']).toContain(progress.data?.status);
        },
        { timeout: 3000 }
      );

      expect(mockAdapter.fetchPage).toHaveBeenCalledWith(
        undefined,
        '2026-01-15T00:00:00Z'
      );
    });
  });

  describe('skip cache integration', () => {
    it('skips contacts already in KG or pending suggestions', async () => {
      const skipCache = createMockSkipCache();
      skipCache.getSkipReason
        .mockReturnValueOnce(null) // a@test.com — new
        .mockReturnValueOnce('kg_contact'); // b@test.com — already in KG

      mockAdapter = createMockAdapter({
        fetchPage: vi.fn().mockResolvedValueOnce({
          items: ['msg'],
          total_estimate: 1,
        }),
        extractContacts: vi
          .fn()
          .mockReturnValue([
            makeContact('a@test.com'),
            makeContact('b@test.com'),
          ]),
      });

      orchestrator = new DataSourceScanOrchestrator(mockAdapter, {
        skipCache: skipCache as any,
      });

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data).toHaveLength(1);
      expect(contacts.data![0].email).toBe('a@test.com');
    });
  });

  describe('self-email filtering', () => {
    it('filters out the user own email', async () => {
      mockAdapter = createMockAdapter({
        getUserIdentifier: vi.fn().mockResolvedValue('me@test.com'),
        fetchPage: vi.fn().mockResolvedValueOnce({
          items: ['msg'],
          total_estimate: 1,
        }),
        extractContacts: vi
          .fn()
          .mockReturnValue([
            makeContact('me@test.com'),
            makeContact('other@test.com'),
          ]),
      });
      orchestrator = new DataSourceScanOrchestrator(mockAdapter);

      await orchestrator.startScan();

      await vi.waitFor(
        () => {
          const progress = orchestrator.getProgress();
          expect(progress.data?.status).toBe('completed');
        },
        { timeout: 3000 }
      );

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data).toHaveLength(1);
      expect(contacts.data![0].email).toBe('other@test.com');
    });
  });
});
