// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Types for GmailScanService
 * Story 5.2: Discover Contacts from Gmail
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */

/** Status of a Gmail email scan session */
export type ScanStatus =
  | 'idle'
  | 'scanning'
  | 'completed'
  | 'cancelled'
  | 'error';

/** Progress information for a running Gmail scan */
export interface ScanProgress {
  status: ScanStatus;
  total_emails: number;
  scanned_emails: number;
  discovered_contacts: number;
  duplicates_skipped: number;
  started_at: string;
  estimated_remaining_seconds?: number;
  error_message?: string;
  scan_rate_per_minute?: number;
  /** Number of unique companies extracted (Story 5.3) */
  discovered_companies?: number;
  /** Story 5.6: Rate limit status for UI display */
  rate_limited?: boolean;
  rate_limit_retry_in_seconds?: number;
  /** Number of suggestions created after scan completion */
  suggestions_created?: number;
  /** Number of contacts filtered as noise by classifier */
  noise_filtered?: number;
}

/** Scan state for persistence/resume (Story 5.6) */
export interface ScanState {
  status: 'idle' | 'scanning' | 'paused' | 'completed';
  started_at: string | null;
  last_page_token: string | null;
  emails_scanned: number;
  contacts_found: number;
  last_error: string | null;
  updated_at: string;
}

// DiscoveredContact and DiscoveredCompany are shared scan types — re-exported
// from the canonical shared location in core scanning infrastructure.
export type {
  DiscoveredContact,
  DiscoveredCompany,
} from '../../../services/kg/integrations/scanning/types';

/** Options for starting a scan */
export interface ScanOptions {
  /** If true, only scan emails since last scan timestamp */
  incremental?: boolean;
  /** Maximum number of emails to scan (for testing/limiting) */
  max_emails?: number;
  /**
   * Story 5.12: ISO datetime; when present, only scan messages newer than this.
   * Translates to `q=after:<epoch>` on the Gmail API request.
   * Takes precedence over `incremental` when both are set.
   */
  since?: string;
  /**
   * Story 5.12: Cap unique senders. Once `discoveredContacts` reaches this count,
   * the scan stops at the next batch boundary with status='completed'.
   */
  max_unique_senders?: number;
}

/** Gmail API message metadata (headers-only format) */
export interface GmailMessageMetadata {
  id: string;
  thread_id?: string;
  headers: GmailHeader[];
  internal_date?: string;
}

/** A single email header key-value pair */
export interface GmailHeader {
  name: string;
  value: string;
}

/** Parsed email address from a header value */
export interface ParsedEmailAddress {
  email: string;
  name?: string;
}

/** Configuration for Gmail API scan requests */
export const GMAIL_SCAN_CONFIG = {
  user_id: 'me',
  max_results: 100, // Batch size per API request
  format: 'metadata' as const, // Headers only, no body
  metadata_headers: ['From', 'To', 'Cc', 'Date'],
} as const;

/** Configuration for rate limit handling */
export const RATE_LIMIT_CONFIG = {
  initial_backoff_ms: 1000,
  max_backoff_ms: 60000,
  max_retries: 5,
  backoff_multiplier: 2,
} as const;
