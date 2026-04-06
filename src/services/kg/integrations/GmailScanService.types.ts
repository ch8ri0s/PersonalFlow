// SPDX-License-Identifier: EUPL-1.2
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

/** A contact discovered from email headers */
export interface DiscoveredContact {
  email: string;
  name?: string;
  first_seen_at: string;
  last_seen_at: string;
  occurrence_count: number;
  /** Company extracted from email domain (Story 5.3) */
  company?: DiscoveredCompany;
  /** Story 38.3: Number of emails where user received FROM this address */
  from_count: number;
  /** Story 38.3: Number of emails where user sent TO this address (To/Cc) */
  to_count: number;
}

/** A company extracted from email domain (Story 5.3) */
export interface DiscoveredCompany {
  domain: string;
  company_name: string;
  confidence: number;
  /** ID of existing company entity in KG, if matched */
  matched_company_id?: string;
}

/** Options for starting a scan */
export interface ScanOptions {
  /** If true, only scan emails since last scan timestamp */
  incremental?: boolean;
  /** Maximum number of emails to scan (for testing/limiting) */
  max_emails?: number;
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
