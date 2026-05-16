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
