/**
 * Tests for CsvScanAdapter
 * Story 5.11: Validate Architecture with CSV Scan Adapter
 *
 * Tasks 1, 8.1, 8.2: Unit tests for CsvScanAdapter methods
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CsvScanAdapter } from '../../../../../src/services/kg/integrations/scanning/adapters/CsvScanAdapter';
import type { CsvRow } from '../../../../../src/services/kg/integrations/scanning/adapters/CsvScanAdapter';

function createMockCompanyService() {
  return {
    extractCompanyFromEmail: vi.fn((email: string) => {
      const domain = email.split('@')[1];
      if (!domain) return null;
      // Simulate public provider filtering
      const publicDomains = ['gmail.com', 'yahoo.com', 'hotmail.com'];
      if (publicDomains.includes(domain)) return null;
      return {
        domain,
        company_name:
          domain.split('.')[0].charAt(0).toUpperCase() +
          domain.split('.')[0].slice(1),
        confidence: 0.7,
        source: 'domain' as const,
      };
    }),
    extractBaseDomain: vi.fn(),
    domainToCompanyName: vi.fn(),
    extractCompaniesFromContacts: vi.fn(),
    matchCompanyInKG: vi.fn(),
  };
}

describe('CsvScanAdapter', () => {
  let adapter: CsvScanAdapter;
  let mockCompanyService: ReturnType<typeof createMockCompanyService>;
  const sampleRows: CsvRow[] = [
    { email: 'alice@acme.com', name: 'Alice Smith' },
    { email: 'bob@corp.com', first_name: 'Bob', last_name: 'Jones' },
    { email: 'carol@gmail.com' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyService = createMockCompanyService();
    adapter = new CsvScanAdapter(sampleRows, mockCompanyService as any);
  });

  describe('source_id and source_context', () => {
    it('has correct source identifiers', () => {
      expect(adapter.source_id).toBe('csv');
      expect(adapter.source_context).toBe('csv_import');
    });
  });

  describe('isReady()', () => {
    it('returns true when rows are available', async () => {
      expect(await adapter.isReady()).toBe(true);
    });

    it('returns false when no rows', async () => {
      const emptyAdapter = new CsvScanAdapter([], mockCompanyService as any);
      expect(await emptyAdapter.isReady()).toBe(false);
    });
  });

  describe('getUserIdentifier()', () => {
    it('returns null (no authenticated user for CSV)', async () => {
      expect(await adapter.getUserIdentifier()).toBeNull();
    });
  });

  describe('fetchPage()', () => {
    it('returns all rows in a single page', async () => {
      const page = await adapter.fetchPage();
      expect(page.items).toEqual(sampleRows);
      expect(page.next_page_token).toBeUndefined();
    });

    it('returns empty items for empty adapter', async () => {
      const emptyAdapter = new CsvScanAdapter([], mockCompanyService as any);
      const page = await emptyAdapter.fetchPage();
      expect(page.items).toEqual([]);
    });
  });

  describe('extractContacts()', () => {
    it('maps rows to DiscoveredContact[] with email, name, occurrence_count=1', () => {
      const contacts = adapter.extractContacts(sampleRows);

      expect(contacts).toHaveLength(3);
      expect(contacts[0].email).toBe('alice@acme.com');
      expect(contacts[0].name).toBe('Alice Smith');
      expect(contacts[0].occurrence_count).toBe(1);

      expect(contacts[1].email).toBe('bob@corp.com');
      expect(contacts[1].name).toBe('Bob Jones');
      expect(contacts[1].occurrence_count).toBe(1);

      expect(contacts[2].email).toBe('carol@gmail.com');
      expect(contacts[2].name).toBeUndefined();
      expect(contacts[2].occurrence_count).toBe(1);
    });

    it('extracts company from email domain', () => {
      const contacts = adapter.extractContacts(sampleRows);

      // acme.com → company extracted
      expect(contacts[0].company).toBeDefined();
      expect(contacts[0].company?.domain).toBe('acme.com');

      // corp.com → company extracted
      expect(contacts[1].company).toBeDefined();
      expect(contacts[1].company?.domain).toBe('corp.com');

      // gmail.com → public provider, no company
      expect(contacts[2].company).toBeUndefined();
    });

    it('sets first_seen_at and last_seen_at to current time', () => {
      const contacts = adapter.extractContacts(sampleRows);
      for (const contact of contacts) {
        expect(contact.first_seen_at).toBeTruthy();
        expect(contact.last_seen_at).toBeTruthy();
        expect(contact.first_seen_at).toBe(contact.last_seen_at);
      }
    });

    it('lowercases email addresses', () => {
      const rows: CsvRow[] = [{ email: 'ALICE@ACME.COM', name: 'Alice' }];
      const contacts = adapter.extractContacts(rows);
      expect(contacts[0].email).toBe('alice@acme.com');
    });

    it('combines first_name and last_name when name is absent', () => {
      const rows: CsvRow[] = [
        { email: 'test@test.com', first_name: 'Jane', last_name: 'Doe' },
      ];
      const contacts = adapter.extractContacts(rows);
      expect(contacts[0].name).toBe('Jane Doe');
    });

    it('uses first_name only when last_name is absent', () => {
      const rows: CsvRow[] = [{ email: 'test@test.com', first_name: 'Jane' }];
      const contacts = adapter.extractContacts(rows);
      expect(contacts[0].name).toBe('Jane');
    });

    it('filters rows with missing or invalid email', () => {
      const rows: CsvRow[] = [
        { email: '', name: 'No Email' },
        { email: 'valid@test.com', name: 'Valid' },
        { email: undefined as any, name: 'Undefined Email' },
      ];
      const contacts = adapter.extractContacts(rows);
      expect(contacts).toHaveLength(1);
      expect(contacts[0].email).toBe('valid@test.com');
    });

    it('handles various CSV formats with different field combinations', () => {
      const rows: CsvRow[] = [
        { email: 'a@test.com', name: 'Full Name' },
        { email: 'b@test.com', first_name: 'First', last_name: 'Last' },
        {
          email: 'c@test.com',
          name: 'Name',
          first_name: 'Ignored',
          last_name: 'Also',
        },
        { email: 'd@test.com' },
      ];
      const contacts = adapter.extractContacts(rows);
      expect(contacts[0].name).toBe('Full Name');
      expect(contacts[1].name).toBe('First Last');
      expect(contacts[2].name).toBe('Name'); // name takes precedence
      expect(contacts[3].name).toBeUndefined();
    });
  });

  describe('classifyError()', () => {
    it('returns fatal for all errors', () => {
      expect(adapter.classifyError(new Error('any error'))).toBe('fatal');
      expect(adapter.classifyError('string error')).toBe('fatal');
      expect(adapter.classifyError(null)).toBe('fatal');
    });
  });

  describe('refreshAuth()', () => {
    it('returns false (no auth for CSV)', async () => {
      expect(await adapter.refreshAuth()).toBe(false);
    });
  });

  describe('getLastScanTimestamp()', () => {
    it('returns null (no incremental for CSV)', async () => {
      expect(await adapter.getLastScanTimestamp()).toBeNull();
    });
  });

  describe('storeLastScanTimestamp()', () => {
    it('is a no-op that resolves to undefined', async () => {
      await expect(adapter.storeLastScanTimestamp()).resolves.toBeUndefined();
    });
  });
});
