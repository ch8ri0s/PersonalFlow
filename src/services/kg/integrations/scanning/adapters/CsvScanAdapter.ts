// SPDX-License-Identifier: EUPL-1.2
/**
 * CsvScanAdapter - CSV implementation of DataSourceScanAdapter
 * Story 5.11: Validate Architecture with CSV Scan Adapter
 *
 * Accepts pre-parsed CSV rows and routes them through the adapter pipeline
 * (orchestrator → suggestion pipeline). This is a DISTINCT import path from
 * BulkImportService which creates entities directly.
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */
import type {
  DataSourceScanAdapter,
  ScanPage,
  ScanErrorCategory,
} from '../DataSourceScanAdapter';
import type { DiscoveredContact } from '../../GmailScanService.types';
import type { CompanyExtractionService } from '../../CompanyExtractionService';

/** A single row of pre-parsed CSV data. */
export interface CsvRow {
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
}

export class CsvScanAdapter implements DataSourceScanAdapter<CsvRow> {
  readonly source_id = 'csv';
  readonly source_context = 'csv_import';

  private rows: CsvRow[];
  private companyService: CompanyExtractionService;

  constructor(rows: CsvRow[], companyService: CompanyExtractionService) {
    this.rows = rows;
    this.companyService = companyService;
  }

  async isReady(): Promise<boolean> {
    return this.rows.length > 0;
  }

  async getUserIdentifier(): Promise<string | null> {
    return null; // No authenticated user for CSV
  }

  async fetchPage(): Promise<ScanPage<CsvRow>> {
    return { items: this.rows }; // Single page, all rows at once
  }

  extractContacts(items: CsvRow[]): DiscoveredContact[] {
    const now = new Date().toISOString();
    return items
      .filter((row) => row.email && typeof row.email === 'string')
      .map((row) => {
        const name =
          row.name ||
          [row.first_name, row.last_name].filter(Boolean).join(' ') ||
          undefined;
        const extraction = this.companyService.extractCompanyFromEmail(
          row.email
        );
        return {
          email: row.email.toLowerCase(),
          name,
          first_seen_at: now,
          last_seen_at: now,
          occurrence_count: 1,
          from_count: 0,
          to_count: 0,
          company: extraction
            ? {
                domain: extraction.domain,
                company_name: extraction.company_name,
                confidence: extraction.confidence,
              }
            : undefined,
        };
      });
  }

  classifyError(): ScanErrorCategory {
    return 'fatal'; // No retry for CSV
  }

  async refreshAuth(): Promise<boolean> {
    return false; // No auth
  }

  async getLastScanTimestamp(): Promise<string | null> {
    return null; // No incremental
  }

  async storeLastScanTimestamp(): Promise<void> {
    // No-op
  }
}
