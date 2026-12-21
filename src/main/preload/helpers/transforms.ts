// SPDX-License-Identifier: EUPL-1.2
/**
 * Snake_case → camelCase transforms applied at the preload IPC boundary for
 * Gmail scan progress payloads. Backend GmailScanService emits ScanProgress
 * with snake_case keys (KG convention); the renderer's GmailScanProgress type
 * is camelCase.
 *
 * Mirrors the transformer in
 * src/renderer/src/hooks/integrations/useDataSourceScan.ts (newer datasource
 * hook), which preload cannot import from.
 */

export const transformScanProgressFromBackend = (raw: any): any => {
  if (!raw || typeof raw !== 'object') return raw;
  return {
    status: raw.status,
    totalEmails: raw.total_emails ?? 0,
    scannedEmails: raw.scanned_emails ?? 0,
    discoveredContacts: raw.discovered_contacts ?? 0,
    discoveredCompanies: raw.discovered_companies ?? 0,
    duplicatesSkipped: raw.duplicates_skipped ?? 0,
    startedAt: raw.started_at ?? '',
    estimatedRemainingSeconds: raw.estimated_remaining_seconds,
    errorMessage: raw.error_message,
    errorCode: raw.error_code,
    scanRatePerMinute: raw.scan_rate_per_minute,
    rateLimited: raw.rate_limited,
    rateLimitRetryInSeconds: raw.rate_limit_retry_in_seconds,
    noiseFiltered: raw.noise_filtered,
  };
};

export const transformScanProgressResult = async (
  resultPromise: Promise<any>
): Promise<any> => {
  const result = await resultPromise;
  if (result?.success && result.data) {
    return { ...result, data: transformScanProgressFromBackend(result.data) };
  }
  return result;
};

/**
 * Story 56.2 employment-asOf payloads. Backend RelationshipQueryService emits
 * snake_case (KG convention); the renderer consumes camelCase.
 */
export const transformEmploymentAsOfFromBackend = (raw: any): any => ({
  relationId: raw.relation_id,
  companyId: raw.company_id,
  companyName: raw.company_name ?? null,
  jobTitle: raw.job_title ?? null,
  startDate: raw.start_date ?? null,
  endDate: raw.end_date ?? null,
  isCurrent: raw.is_current ?? false,
});

export const transformContactAtCompanyFromBackend = (raw: any): any => ({
  relationId: raw.relation_id,
  contactId: raw.contact_id,
  contactName: raw.contact_name ?? null,
  jobTitle: raw.job_title ?? null,
  startDate: raw.start_date ?? null,
  endDate: raw.end_date ?? null,
});

/** Await a ServiceResult and map its `data` array through `itemFn`. */
export const transformArrayResult = async (
  resultPromise: Promise<any>,
  itemFn: (raw: any) => any
): Promise<any> => {
  const result = await resultPromise;
  if (result?.success && Array.isArray(result.data)) {
    return { ...result, data: result.data.map(itemFn) };
  }
  return result;
};
