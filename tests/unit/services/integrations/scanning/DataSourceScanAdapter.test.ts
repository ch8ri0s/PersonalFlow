/**
 * Tests for DataSourceScanAdapter interface and types
 * Story 5.9 Task 1: Define DataSourceScanAdapter interface
 */
import { describe, it, expect } from 'vitest';
import type {
  DataSourceScanAdapter,
  ScanPage,
  ScanErrorCategory,
  DataSourceScanAdapterCapabilities,
} from '../../../../../src/services/kg/integrations/scanning/DataSourceScanAdapter';

describe('DataSourceScanAdapter types', () => {
  describe('ScanErrorCategory', () => {
    it('accepts all valid error categories', () => {
      const categories: ScanErrorCategory[] = [
        'retriable',
        'fatal',
        'auth_expired',
        'rate_limited',
      ];
      expect(categories).toHaveLength(4);
    });
  });

  describe('ScanPage', () => {
    it('creates a ScanPage with items and optional tokens', () => {
      const page: ScanPage<string> = {
        items: ['a', 'b', 'c'],
        next_page_token: 'token123',
        total_estimate: 100,
      };
      expect(page.items).toHaveLength(3);
      expect(page.next_page_token).toBe('token123');
      expect(page.total_estimate).toBe(100);
    });

    it('creates a ScanPage without optional fields', () => {
      const page: ScanPage<number> = {
        items: [1, 2],
      };
      expect(page.items).toHaveLength(2);
      expect(page.next_page_token).toBeUndefined();
      expect(page.total_estimate).toBeUndefined();
    });
  });

  describe('DataSourceScanAdapterCapabilities', () => {
    it('creates capabilities with all fields', () => {
      const caps: DataSourceScanAdapterCapabilities = {
        supports_incremental: true,
        supports_cancel: true,
        has_rate_limits: false,
      };
      expect(caps.supports_incremental).toBe(true);
      expect(caps.supports_cancel).toBe(true);
      expect(caps.has_rate_limits).toBe(false);
    });
  });

  describe('DataSourceScanAdapter interface', () => {
    it('can be implemented as a mock adapter', () => {
      const mockAdapter: DataSourceScanAdapter<string> = {
        source_id: 'test',
        source_context: 'test_scan',
        isReady: async () => true,
        getUserIdentifier: async () => 'test@example.com',
        fetchPage: async () => ({ items: [] }),
        extractContacts: () => [],
        classifyError: () => 'fatal',
        refreshAuth: async () => false,
        getLastScanTimestamp: async () => null,
        storeLastScanTimestamp: async () => {},
      };
      expect(mockAdapter.source_id).toBe('test');
      expect(mockAdapter.source_context).toBe('test_scan');
    });

    it('adapter methods return expected types', async () => {
      const mockAdapter: DataSourceScanAdapter<string> = {
        source_id: 'test',
        source_context: 'test_scan',
        isReady: async () => true,
        getUserIdentifier: async () => 'user@test.com',
        fetchPage: async () => ({
          items: ['item1'],
          next_page_token: 'next',
          total_estimate: 10,
        }),
        extractContacts: (items) =>
          items.map((item) => ({
            email: `${item}@test.com`,
            first_seen_at: '2026-01-01',
            last_seen_at: '2026-01-01',
            occurrence_count: 1,
          })),
        classifyError: () => 'retriable',
        refreshAuth: async () => true,
        getLastScanTimestamp: async () => '2026-01-01T00:00:00Z',
        storeLastScanTimestamp: async () => {},
      };

      expect(await mockAdapter.isReady()).toBe(true);
      expect(await mockAdapter.getUserIdentifier()).toBe('user@test.com');

      const page = await mockAdapter.fetchPage();
      expect(page.items).toHaveLength(1);

      const contacts = mockAdapter.extractContacts(['alice']);
      expect(contacts).toHaveLength(1);
      expect(contacts[0].email).toBe('alice@test.com');

      expect(mockAdapter.classifyError(new Error('test'))).toBe('retriable');
      expect(await mockAdapter.refreshAuth()).toBe(true);
      expect(await mockAdapter.getLastScanTimestamp()).toBe('2026-01-01T00:00:00Z');
    });
  });
});
