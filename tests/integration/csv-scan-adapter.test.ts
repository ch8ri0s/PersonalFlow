/**
 * Integration tests for CsvScanAdapter
 * Story 5.11 Tasks 4, 5, 8.3, 8.4
 *
 * Tests the full CSV scan flow: adapter → orchestrator → discovered contacts
 * and cross-source dedup with Gmail + CSV overlap.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
  logError: vi.fn(),
}));

import { CsvScanAdapter } from '../../src/services/kg/integrations/scanning/adapters/CsvScanAdapter';
import type { CsvRow } from '../../src/services/kg/integrations/scanning/adapters/CsvScanAdapter';
import { DataSourceScanOrchestrator } from '../../src/services/kg/integrations/scanning/DataSourceScanOrchestrator';
import type { IScanSkipCache } from '../../src/services/kg/integrations/scanning/DataSourceScanOrchestrator';
import { CompanyExtractionService } from '../../src/services/kg/integrations/CompanyExtractionService';

/** Simple skip cache backed by a Set for integration tests. */
class TestSkipCache implements IScanSkipCache {
  private emails = new Map<string, string>();

  addEmail(email: string, reason: string): void {
    this.emails.set(email.toLowerCase(), reason);
  }

  async build(): Promise<void> {
    // Already populated via addEmail()
  }

  getSkipReason(email: string): string | null {
    return this.emails.get(email.toLowerCase()) ?? null;
  }

  clear(): void {
    this.emails.clear();
  }
}

describe('CsvScanAdapter Integration', () => {
  let companyService: CompanyExtractionService;

  beforeEach(() => {
    companyService = new CompanyExtractionService();
  });

  describe('Task 5: End-to-end CSV scan flow', () => {
    it('CSV adapter → orchestrator → discovered contacts', async () => {
      const rows: CsvRow[] = [
        { email: 'alice@acme.com', name: 'Alice Smith' },
        { email: 'bob@corp.com', first_name: 'Bob', last_name: 'Jones' },
        { email: 'carol@gmail.com' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter);

      const result = await orchestrator.startScan();
      expect(result.success).toBe(true);

      // Wait for async scan to complete
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.success).toBe(true);
      expect(contacts.data).toBeDefined();
      expect(contacts.data!.length).toBe(3);

      const emails = contacts.data!.map((c) => c.email);
      expect(emails).toContain('alice@acme.com');
      expect(emails).toContain('bob@corp.com');
      expect(emails).toContain('carol@gmail.com');

      // Verify occurrence_count is 1 for all (CSV = single occurrence)
      for (const contact of contacts.data!) {
        expect(contact.occurrence_count).toBe(1);
      }
    });

    it('verifies source_id and source_context are correct', () => {
      const adapter = new CsvScanAdapter([], companyService);
      expect(adapter.source_id).toBe('csv');
      expect(adapter.source_context).toBe('csv_import');
    });

    it('extracts company info from corporate domains', async () => {
      const rows: CsvRow[] = [
        { email: 'dev@microsoft.com', name: 'MS Dev' },
        { email: 'user@gmail.com', name: 'Gmail User' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter);

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      const msContact = contacts.data!.find((c) => c.email === 'dev@microsoft.com');
      const gmailContact = contacts.data!.find((c) => c.email === 'user@gmail.com');

      expect(msContact?.company).toBeDefined();
      expect(msContact?.company?.company_name).toBe('Microsoft');
      expect(gmailContact?.company).toBeUndefined(); // Public provider
    });
  });

  describe('Task 4: Cross-source dedup', () => {
    it('skips email already pending from Gmail scan (pending_suggestion)', async () => {
      const skipCache = new TestSkipCache();
      skipCache.addEmail('john@example.com', 'pending_suggestion');

      const rows: CsvRow[] = [
        { email: 'john@example.com', name: 'John Doe' },
        { email: 'jane@example.com', name: 'Jane Doe' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter, { skipCache });

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('jane@example.com');

      // Verify duplicate was tracked in progress
      const progress = orchestrator.getProgress();
      expect(progress.data!.duplicates_skipped).toBe(1);
    });

    it('skips email that already exists as KG contact', async () => {
      const skipCache = new TestSkipCache();
      skipCache.addEmail('existing@corp.com', 'kg_contact');

      const rows: CsvRow[] = [
        { email: 'existing@corp.com', name: 'Existing Contact' },
        { email: 'new@corp.com', name: 'New Contact' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter, { skipCache });

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('new@corp.com');
    });

    it('skips blocklisted email', async () => {
      const skipCache = new TestSkipCache();
      skipCache.addEmail('blocked@spam.com', 'blocklist');

      const rows: CsvRow[] = [
        { email: 'blocked@spam.com', name: 'Blocked' },
        { email: 'allowed@corp.com', name: 'Allowed' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter, { skipCache });

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('allowed@corp.com');
    });

    it('skips multiple sources: Gmail pending + KG contact + blocklist', async () => {
      const skipCache = new TestSkipCache();
      skipCache.addEmail('gmail-pending@test.com', 'pending_suggestion');
      skipCache.addEmail('kg-contact@test.com', 'kg_contact');
      skipCache.addEmail('blocked@test.com', 'blocklist');

      const rows: CsvRow[] = [
        { email: 'gmail-pending@test.com', name: 'From Gmail' },
        { email: 'kg-contact@test.com', name: 'In KG' },
        { email: 'blocked@test.com', name: 'Blocked' },
        { email: 'brand-new@test.com', name: 'Brand New' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter, { skipCache });

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const contacts = orchestrator.getDiscoveredContacts();
      expect(contacts.data!.length).toBe(1);
      expect(contacts.data![0].email).toBe('brand-new@test.com');
      expect(orchestrator.getProgress().data!.duplicates_skipped).toBe(3);
    });
  });

  describe('Orchestrator lifecycle', () => {
    it('reports scan progress correctly', async () => {
      const rows: CsvRow[] = [
        { email: 'a@test.com' },
        { email: 'b@test.com' },
      ];

      const adapter = new CsvScanAdapter(rows, companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter);

      const progressUpdates: any[] = [];
      orchestrator.onProgress((p) => progressUpdates.push({ ...p }));

      await orchestrator.startScan();
      await waitForScanCompletion(orchestrator);

      const finalProgress = orchestrator.getProgress();
      expect(finalProgress.data!.status).toBe('completed');
      expect(finalProgress.data!.discovered_contacts).toBe(2);
    });

    it('rejects scan when adapter is not ready (empty rows)', async () => {
      const adapter = new CsvScanAdapter([], companyService);
      const orchestrator = new DataSourceScanOrchestrator(adapter);

      const result = await orchestrator.startScan();
      expect(result.success).toBe(false);
      expect(result.error).toContain('not ready');
    });
  });
});

/** Helper: poll orchestrator progress until scan completes or times out. */
async function waitForScanCompletion(
  orchestrator: DataSourceScanOrchestrator,
  timeoutMs = 5000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const progress = orchestrator.getProgress();
    if (
      progress.data &&
      (progress.data.status === 'completed' ||
        progress.data.status === 'error' ||
        progress.data.status === 'cancelled')
    ) {
      return;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('Scan did not complete within timeout');
}
