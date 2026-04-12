// SPDX-License-Identifier: EUPL-1.2

/**
 * Company event payloads.
 * Channel prefix: 'company' → 'company:bulkEnrichmentProgress'
 */
export interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

export interface CompanyEvents {
  bulkEnrichmentProgress: BulkEnrichmentProgress;
}
