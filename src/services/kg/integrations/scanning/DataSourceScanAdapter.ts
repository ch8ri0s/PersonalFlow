// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceScanAdapter - Generic interface for pluggable data source scanning
 * Story 5.9: Data Source Scan Adapter — Backend Architecture
 *
 * New data sources (Outlook, LinkedIn, CSV, etc.) only need to implement this
 * interface; the orchestrator handles pagination, retry, progress, and suggestion
 * creation.
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */
import type { DiscoveredContact } from './types';
import type {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../privacy/consentInterlock';

// ── Error Classification ────────────────────────────────────────────────

/** Error categories for the orchestrator's retry/abort logic. */
export type ScanErrorCategory =
  | 'retriable'
  | 'fatal'
  | 'auth_expired'
  | 'rate_limited'
  | typeof CONSENT_REQUIRED_CODE
  | typeof CONSENT_UNAVAILABLE_CODE;

// ── Paginated Results ───────────────────────────────────────────────────

/** A single page of raw items returned by the adapter's fetchPage(). */
export interface ScanPage<T = unknown> {
  items: T[];
  next_page_token?: string;
  total_estimate?: number;
}

// ── Adapter Capabilities ────────────────────────────────────────────────

/** Declares what a specific adapter supports. */
export interface DataSourceScanAdapterCapabilities {
  supports_incremental: boolean;
  supports_cancel: boolean;
  has_rate_limits: boolean;
}

// ── Adapter Interface ───────────────────────────────────────────────────

/**
 * Contract that every data-source scan adapter must implement.
 *
 * The orchestrator calls these methods in a well-defined lifecycle:
 *   isReady() → getUserIdentifier() → fetchPage() loop → extractContacts()
 *
 * Error paths:
 *   classifyError() → retriable: exponential backoff
 *                   → rate_limited: backoff + UI notification
 *                   → auth_expired: refreshAuth() then retry
 *                   → fatal: abort scan
 */
export interface DataSourceScanAdapter<TRawItem = unknown> {
  /** Unique source identifier (e.g. 'gmail', 'outlook', 'csv'). */
  readonly source_id: string;

  /** Context tag for suggestions (e.g. 'gmail_scan', 'outlook_scan'). */
  readonly source_context: string;

  /** Check if source is connected and ready to scan. */
  isReady(): Promise<boolean>;

  /** Get the authenticated user's identifier (for self-email filtering). */
  getUserIdentifier(): Promise<string | null>;

  /** Fetch one page of raw items from the source. */
  fetchPage(
    page_token?: string,
    after_timestamp?: string
  ): Promise<ScanPage<TRawItem>>;

  /** Extract contacts from raw items. */
  extractContacts(items: TRawItem[]): DiscoveredContact[];

  /** Classify an error for the orchestrator's retry logic. */
  classifyError(error: unknown): ScanErrorCategory;

  /** Attempt to refresh authentication (called on auth_expired). */
  refreshAuth(): Promise<boolean>;

  /** Get last successful scan timestamp (for incremental scans). */
  getLastScanTimestamp(): Promise<string | null>;

  /** Store last scan timestamp after successful completion. */
  storeLastScanTimestamp(): Promise<void>;
}
