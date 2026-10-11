// SPDX-License-Identifier: EUPL-1.2
/**
 * Gmail IPC Operations
 *
 * Type definitions for gmail:* and gmail:scan:* IPC channels handled by
 * src/plugins/gmail/handlers/gmail{,Scan,Data}Handlers.ts.
 *
 * Channel patterns:
 *   gmail:${methodName}
 *   gmail:scan:${methodName}
 *
 * NOTE: Backend gmail schemas use snake_case params (`max_emails`, `force`,
 * etc.) and return snake_case fields (`last_scan_at`). `gmailScanClient` MUST
 * be created with case transforms DISABLED; callers pass verbatim keys.
 *
 * Architecture Correction — typed IPC client for Gmail.
 */

import type { ServiceResult } from '../createIPCClient';

// ===== Scan channels (gmail:scan:*) =====

export interface GmailScanStartParams {
  incremental?: boolean;
  max_emails?: number;
}

export interface GmailScanProgress {
  status: string;
  processed_emails?: number;
  total_emails?: number;
  total_processed?: number;
  suggestions_created?: number;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  [key: string]: unknown;
}

export interface GmailScanSuggestionsResult {
  suggestions_created: number;
  total_processed?: number;
  [key: string]: unknown;
}

export interface GmailScanLastTimestampResult {
  last_scan_at: string | null;
}

/**
 * Gmail Scan operations (gmail:scan:*).
 *
 * The `last-timestamp` channel uses a kebab key. TypeScript supports string
 * literal method names, so callers invoke it as
 * `gmailScanClient['last-timestamp']()`.
 */
export interface GmailScanOperations {
  start: (
    params?: GmailScanStartParams
  ) => Promise<ServiceResult<GmailScanProgress>>;
  progress: () => Promise<ServiceResult<GmailScanProgress>>;
  cancel: () => Promise<ServiceResult<void>>;
  status: () => Promise<ServiceResult<GmailScanProgress>>;
  createSuggestions: () => Promise<ServiceResult<GmailScanSuggestionsResult>>;
  'last-timestamp': () => Promise<ServiceResult<GmailScanLastTimestampResult>>;
}

// ===== Top-level gmail channels (gmail:*) =====

export interface GmailStatus {
  connected: boolean;
  email?: string;
  [key: string]: unknown;
}

export interface GmailRefreshParams {
  force?: boolean;
  max_emails?: number;
}

export interface GmailContactSuggestion {
  [key: string]: unknown;
}

export interface GmailRecentEmail {
  [key: string]: unknown;
}

export interface GmailUpcomingEvent {
  [key: string]: unknown;
}

/**
 * Top-level Gmail operations (gmail:*).
 */
export interface GmailOperations {
  getStatus: () => Promise<ServiceResult<GmailStatus>>;
  startOAuth: () => Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  >;
  completeOAuth: (params: {
    code: string;
    state?: string;
  }) => Promise<ServiceResult<GmailStatus>>;
  disconnect: () => Promise<ServiceResult<void>>;
  getUserProfile: () => Promise<ServiceResult<Record<string, unknown>>>;
  refreshToken: () => Promise<ServiceResult<{ refreshed: boolean }>>;
  forceReloadCredentials: () => Promise<ServiceResult<void>>;
  refresh: (
    params?: GmailRefreshParams
  ) => Promise<ServiceResult<GmailScanProgress>>;

  getContactSuggestions: (params?: {
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<GmailContactSuggestion[]>>;
  rejectSuggestion: (params: {
    suggestionId: string;
    reason?: string;
  }) => Promise<ServiceResult<void>>;
  getRecentEmails: (params?: {
    limit?: number;
    contactId?: string;
  }) => Promise<ServiceResult<GmailRecentEmail[]>>;
  getUpcomingEvents: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<GmailUpcomingEvent[]>>;
}
