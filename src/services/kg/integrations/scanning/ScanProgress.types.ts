// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared scan progress types for all data source scanning
 * Story 5.9 Task 7: Move shared types to scanning/
 *
 * Re-exported from GmailScanService.types.ts for backward compatibility.
 */
export type {
  ScanProgress,
  ScanStatus,
  ScanState,
  ScanOptions,
} from '../GmailScanService.types';

export { RATE_LIMIT_CONFIG } from '../GmailScanService.types';

export type { DiscoveredContact, DiscoveredCompany } from './types';
