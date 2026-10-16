// SPDX-License-Identifier: EUPL-1.2

/**
 * Data source scan event payloads.
 * Dynamic channel prefix: `datasource:${sourceId}` → `datasource:gmail:scan:progress`
 *
 * Usage:
 *   import { createDatasourceEvents } from '@/ipc/clients';
 *   const events = createDatasourceEvents('gmail');
 *   events.on('scan:progress', (data) => { ... });
 */
export interface DatasourceScanProgressPayload {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  total_emails: number;
  scanned_emails: number;
  discovered_contacts: number;
  duplicates_skipped: number;
  started_at: string;
  estimated_remaining_seconds?: number;
  error_message?: string;
  /** Consent refusal code (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`) when consent stopped the scan. */
  error_code?: string;
  scan_rate_per_minute?: number;
  rate_limited?: boolean;
  rate_limit_retry_in_seconds?: number;
  suggestions_created?: number;
  noise_filtered?: number;
}

export interface DatasourceScanEvents {
  'scan:progress': DatasourceScanProgressPayload;
}
