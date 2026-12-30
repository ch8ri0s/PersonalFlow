// SPDX-License-Identifier: EUPL-1.2
/**
 * Miscellaneous IPC Operations
 *
 * Type definitions for Version, User, Activity, Privacy, Analytics,
 * BulkImport, Export, Connector, and App IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Architecture Correction Step 4
 *
 * Usage with IPC Client Factory:
 *   import { createDirectIPCClient, createIPCClient } from '../createIPCClient';
 *   import type { VersionDirectOperations } from './miscOperations';
 *
 *   const versionClient = createDirectIPCClient<VersionDirectOperations>('version');
 *   const result = await versionClient.getInfo();
 */

import type { ServiceResult } from '../createIPCClient';

/**
 * `kg:user:getOnboarding` / `kg:user:updateOnboarding` payload (Story 93.1):
 * `state` plus the step to resume at (1–3); `completed` stays for older
 * callers. Single-word keys, so no case conversion at the bridge.
 */
export interface OnboardingStatusResult {
  state: 'not_started' | 'in_progress' | 'completed';
  step: number;
  completed: boolean;
}

// =============================================================================
// Version Direct Operations (window.kg.version.*)
// =============================================================================

/**
 * Version operations available through direct API (window.kg.version.*).
 * These provide update checking, downloading, installing, and release info.
 */
export interface VersionDirectOperations {
  /** Check for available updates */
  check: () => Promise<ServiceResult<unknown>>;

  /** Get current version information */
  getInfo: () => Promise<ServiceResult<unknown>>;

  /** Download the latest available update */
  download: () => Promise<ServiceResult<unknown>>;

  /** Install a previously downloaded update */
  install: () => Promise<ServiceResult<unknown>>;

  /** Open the releases page in the default browser */
  openReleases: () => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// User Direct Operations (window.kg.user.*)
// =============================================================================

/**
 * User operations available through direct API (window.kg.user.*).
 * These provide user profile, preferences, and onboarding management.
 */
export interface UserDirectOperations {
  /** Get the current user profile */
  getCurrent: () => Promise<ServiceResult<unknown>>;

  /** Update the current user profile */
  update: (data: unknown) => Promise<ServiceResult<unknown>>;

  /** Get all user preferences */
  getPreferences: () => Promise<ServiceResult<unknown>>;

  /** Set a single user preference by key */
  setPreference: (
    key: string,
    value: unknown
  ) => Promise<ServiceResult<unknown>>;

  /** Get the current onboarding state (AD-32 single reader) */
  getOnboarding: () => Promise<ServiceResult<OnboardingStatusResult>>;

  /** Update onboarding progress; answers the derived status */
  updateOnboarding: (
    step: number,
    completed: boolean
  ) => Promise<ServiceResult<OnboardingStatusResult>>;

  /** List all emails owned by the current user (has_email relations). */
  getEmails: () => Promise<
    ServiceResult<
      Array<{
        id: string;
        address: string;
        type: 'work' | 'personal' | 'other';
        is_primary: boolean;
      }>
    >
  >;

  /** Add an email to the current user. */
  addEmail: (params: {
    address: string;
    type?: 'work' | 'personal' | 'other';
    is_primary?: boolean;
  }) => Promise<ServiceResult<{ id: string }>>;

  /** Update an email on the current user. */
  updateEmail: (params: {
    email_id: string;
    address?: string;
    type?: 'work' | 'personal' | 'other';
    is_primary?: boolean;
  }) => Promise<ServiceResult<void>>;

  /** Remove an email from the current user. */
  removeEmail: (params: { email_id: string }) => Promise<ServiceResult<void>>;
}

// =============================================================================
// Activity Direct Operations (window.kg.activity.*)
// =============================================================================

/**
 * Activity operations available through direct API (window.kg.activity.*).
 * These provide background activity tracking and management.
 *
 * Note: onProgress is an event listener and is NOT included here.
 */
export interface ActivityDirectOperations {
  /** Get all currently active background activities */
  getActive: () => Promise<ServiceResult<unknown>>;

  /** Get recent activities with optional limit */
  getRecent: (params?: { limit?: number }) => Promise<ServiceResult<unknown>>;

  /** Cancel an active background activity */
  cancel: (params: { activityId: string }) => Promise<ServiceResult<unknown>>;

  /** Retry a failed background activity */
  retry: (params: { activityId: string }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Privacy Operations (kg:privacy:* via invoke)
// =============================================================================

/** Story 71.3: an Assistant Host's grant, as the renderer receives it. */
export interface AgentHostGrant {
  hostId: string;
  state: 'none' | 'pending' | 'enabled' | 'revoked';
  displayName: string | null;
  toolModes: {
    tool: string;
    mode: string;
    toolClass: 'read' | 'write' | 'propose-only';
  }[];
  mergeMode: 'off' | 'propose';
  redactedFields: string[];
  summariesOnly: boolean;
}

/** Story 71.6: one agent call in Agent Activity (camelCase). */
export interface AgentActivityEntry {
  id: string;
  at: string;
  hostId: string;
  /** Null on a coalesced summary row. */
  sessionId: string | null;
  tool: string | null;
  outcome: 'succeeded' | 'refused' | 'failed';
  reason: string | null;
  entityIdsReturned: string[];
  /** Summary rows only: how many refused calls the row stands for. */
  coalesced: number | null;
}

export interface AgentActivityPage {
  entries: AgentActivityEntry[];
  total: number;
  limit: number;
  offset: number;
}

/** Story 71.6: the weekly local counter (last 7 days). */
export interface AgentActivityWeeklyCounter {
  questionsAnswered: number;
  proposalsMade: number;
  cloudHostEnabled: boolean;
  since: string;
}

/**
 * Privacy operations available through IPC.
 * Each method corresponds to an IPC channel: kg:privacy:${methodName}
 *
 * These provide consent management, audit logging, telemetry control,
 * network allowlisting, and integration manifest inspection.
 */
export interface PrivacyOperations {
  /** Check if consent has been granted for an integration scope */
  hasConsent: (params: {
    integrationType: string;
    scope?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Get all current consent records */
  getConsents: () => Promise<ServiceResult<unknown>>;

  /** Grant consent for an integration scope. Provenance is derived by main.
   * `hostId` is required for `agent_host` (Story 71.3). */
  grantConsent: (params: {
    integrationType: string;
    hostId?: string;
    scopes?: string[];
    expires?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Revoke consent for an integration scope. `hostId` is required for
   * `agent_host` (Story 71.3) and refused for anything else. */
  revokeConsent: (params: {
    integrationType: string;
    hostId?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Story 71.3: one Assistant Host's grant. Tool modes come back as an
   * array (`toolModes: [{ tool, mode, toolClass }]`), never a tool-keyed map:
   * the bridge's deep camelCase transform would rewrite `find-contacts`. */
  getAgentHostGrant: (params: {
    hostId: string;
  }) => Promise<ServiceResult<AgentHostGrant>>;

  /** Story 71.4: every known Assistant Host's grant (the settings host
   * matrix), ordered by `hostId`. Tool modes are arrays, as above. */
  listAgentHostGrants: () => Promise<ServiceResult<AgentHostGrant[]>>;

  /** Story 71.3: change one Assistant Host's grant. Given tool modes are
   * merged into the stored ones. */
  updateAgentHostGrant: (params: {
    hostId: string;
    toolModes?: { tool: string; mode: string }[];
    mergeMode?: 'off' | 'propose';
    redactedFields?: string[];
    summariesOnly?: boolean;
  }) => Promise<ServiceResult<AgentHostGrant>>;

  /** Record that the user declined a consent disclosure (Story 62.2).
   * Audit-only: writes a `decline` audit entry and no Consent record, so a
   * decline never becomes a stored decision the activation gates can read. */
  declineConsent: (params: {
    integrationType: string;
    scopes?: string[];
  }) => Promise<ServiceResult<unknown>>;

  /** Get the privacy audit log with optional filters */
  getAuditLog: (params: {
    filters?: Record<string, unknown>;
    pagination?: { limit?: number; offset?: number };
  }) => Promise<ServiceResult<unknown>>;

  /** Story 71.6: agent calls only, newest first, filtered on the server. */
  getAgentActivity: (params: {
    filters?: {
      hostId?: string;
      outcome?: 'succeeded' | 'refused' | 'failed';
    };
    pagination?: { limit?: number; offset?: number };
  }) => Promise<ServiceResult<AgentActivityPage>>;

  /** Story 71.6: the weekly local counter (audit rows and grant state). */
  getAgentActivityCounter: () => Promise<
    ServiceResult<AgentActivityWeeklyCounter>
  >;

  /** Export the audit log in a specified format and date range */
  exportAuditLog: (params: {
    format?: string;
    dateRange?: Record<string, string>;
  }) => Promise<ServiceResult<unknown>>;

  /** Get the network allowlist for outbound connections */
  getNetworkAllowlist: () => Promise<ServiceResult<unknown>>;

  /** Get the current telemetry opt-in status */
  getTelemetryStatus: () => Promise<ServiceResult<unknown>>;

  /** Enable or disable telemetry collection */
  setTelemetryEnabled: (params: {
    enabled: boolean;
  }) => Promise<ServiceResult<unknown>>;

  /** Get a description of what telemetry data is collected */
  getTelemetryDataDescription: () => Promise<ServiceResult<unknown>>;

  /** Get the privacy manifest for a specific integration */
  getIntegrationManifest: (params: {
    integrationType: string;
  }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Analytics Operations (analytics:* via invoke)
// =============================================================================

/**
 * Analytics operations available through IPC.
 * Each method corresponds to an IPC channel: analytics:${methodName}
 *
 * These provide event tracking, page view tracking, and analytics status.
 */
export interface AnalyticsOperations {
  /** Track a named event with optional properties */
  track: (params: {
    event: string;
    properties?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Track a page view with optional properties.
   * The key MUST be `page` — the main-process schema (`analyticsPageSchema`)
   * validates on that name and silently rejects anything else.
   */
  page: (params: {
    page: string;
    properties?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /** Flush any pending analytics events */
  flush: () => Promise<ServiceResult<unknown>>;

  /** Get the current analytics pipeline status */
  getStatus: (
    params?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// BulkImport Operations (bulk-import:* via invoke)
// =============================================================================

/**
 * Bulk import operations available through IPC.
 * Each method corresponds to an IPC channel: bulk-import:${methodName}
 *
 * Note: Channel names use hyphens, so interface methods use quoted keys.
 */
export interface BulkImportOperations {
  /** Upload a CSV file for bulk import */
  'upload-csv': (params: {
    fileContent: string;
    fileName: string;
    maxPreviewRows?: number;
  }) => Promise<ServiceResult<unknown>>;

  /** Configure column-to-field mapping for an import session */
  'configure-mapping': (params: {
    sessionId: string;
    mappings: unknown[] | Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /** Validate the import data before execution */
  validate: (params: {
    sessionId: string;
    mappings?: unknown[];
    checkDuplicates?: boolean;
  }) => Promise<ServiceResult<unknown>>;

  /** Execute the import with optional configuration */
  execute: (params: {
    sessionId: string;
    mappings?: unknown[];
    importOptions?: Record<string, unknown>;
    options?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /** Get import history with optional limit */
  'get-history': (params?: {
    status?: string;
    limit?: number;
  }) => Promise<ServiceResult<unknown>>;

  /** Get the progress of a running import */
  'get-progress': (params: {
    sessionId: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Generate an error report for a completed import */
  'generate-error-report': (params: {
    sessionId?: string;
    validationResult?: unknown;
    outputPath?: string;
  }) => Promise<ServiceResult<unknown>>;

  /** Auto-detect column-to-field mappings from CSV headers */
  'auto-detect-mappings': (params: {
    sessionId?: string;
    headers?: string[];
    csvColumns?: string[];
  }) => Promise<ServiceResult<unknown>>;

  /**
   * The import preview's check against existing contacts (DW-1132): main
   * re-parses the session's rows with the mappings and runs the matcher
   * `execute` uses. Read-only.
   *
   * Channel: bulk-import:detect-duplicates
   */
  'detect-duplicates': (params: {
    sessionId: string;
    mappings: unknown[];
  }) => Promise<ServiceResult<CsvDuplicatePreview>>;

  /**
   * Stop a running `execute` between batches (DW-1132). Batches already
   * committed stay. `cancelled` is false when no import was running.
   *
   * Channel: bulk-import:cancel-import
   */
  'cancel-import': (params: { sessionId: string }) => Promise<
    ServiceResult<{
      cancelled: boolean;
      /** Kept for a run that has not reached main yet (it starts stopped). */
      queued?: boolean;
    }>
  >;

  /**
   * Import one or more vCard files (Story 90.1). Files travel base64-encoded
   * so the main process can decode each value's CHARSET from the raw bytes.
   *
   * Channel: bulk-import:import-vcard
   */
  'import-vcard': (params: {
    files: Array<{ name: string; contentBase64: string }>;
    duplicateHandling: 'skip' | 'update' | 'create_anyway';
  }) => Promise<ServiceResult<VCardImportReport>>;
}

/** One mapped CSV row of `bulk-import:detect-duplicates`, camelCased. */
export interface CsvDuplicatePreviewRow {
  /** 1-based, numbered like the validation errors and the import report. */
  rowNumber: number;
  name: string | null;
  email: string | null;
  /** The existing contact the import would match, or null. */
  match: { id: string; name: string | null; email: string | null } | null;
  /**
   * The earlier row this one is the same person as, by the import matcher
   * commit runs (DW-1294), or null. Commit creates that row first and then
   * matches this one to it.
   */
  sameAsRow: number | null;
  /**
   * DW-1305: what the import matches under `update` handling, present only
   * where it differs from `match` / `sameAsRow` (the skip lookup). Update
   * mode lets an email match a contact whose phone the row changes, and
   * later rows see the contacts earlier rows updated.
   */
  update?: Pick<CsvDuplicatePreviewRow, 'match' | 'sameAsRow'>;
}

/** Result of `bulk-import:detect-duplicates`, camelCased at the bridge. */
export interface CsvDuplicatePreview {
  sessionId: string;
  totalRows: number;
  rows: CsvDuplicatePreviewRow[];
}

/** Report of `bulk-import:import-vcard`, camelCased at the bridge. */
export interface VCardImportReport {
  added: number;
  merged: number;
  skipped: number;
  files: Array<{
    /** Position in the request — stable id for the report rows. */
    index: number;
    name: string;
    status: 'read' | 'no_contacts' | 'duplicate' | 'rejected';
    contactCount: number;
  }>;
  notImported: Array<{
    fileIndex: number;
    file: string;
    position: number;
    name: string | null;
    reason: 'unreadable' | 'group' | 'no_name' | 'failed';
  }>;
}

// =============================================================================
// Export Operations (export:* via invoke)
// =============================================================================

/**
 * Export operations available through IPC.
 * Each method corresponds to an IPC channel: export:${methodName}
 *
 * These provide contact data export in various formats.
 */
export interface ExportOperations {
  /** Get available export fields */
  getFields: (
    params?: Record<string, unknown>
  ) => Promise<ServiceResult<unknown>>;

  /** Export contacts as vCard format */
  toVCard: (params: {
    contactIds?: string[];
    filters?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  /** Export contacts as CSV format */
  toCsv: (params: {
    contactIds?: string[];
    filters?: Record<string, unknown>;
    selectedFields?: string[];
  }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// Connector Operations (connector:* via invoke)
// =============================================================================

/**
 * Connector operations available through IPC.
 * Each method corresponds to an IPC channel: connector:${methodName}
 *
 * These provide integration connector management and sync status.
 */
export interface ConnectorOperations {
  list: () => Promise<ServiceResult<unknown>>;
  stats: () => Promise<ServiceResult<unknown>>;
  authenticate: (params: {
    name: string;
    credentials: Record<string, string>;
  }) => Promise<ServiceResult<unknown>>;
  'is-authenticated': (params: {
    name: string;
    integrationId: string;
  }) => Promise<ServiceResult<unknown>>;
  disconnect: (params: {
    name: string;
    integrationId: string;
  }) => Promise<ServiceResult<unknown>>;
  'test-connection': (params: {
    name: string;
    integrationId: string;
  }) => Promise<ServiceResult<unknown>>;
  'get-analytics': (params: {
    name: string;
  }) => Promise<ServiceResult<unknown>>;
  /** Get recent sync history for a connector */
  'get-recent-syncs': (params: {
    name: string;
    limit?: number;
  }) => Promise<ServiceResult<unknown>>;
}

// =============================================================================
// App Operations (app:* via invoke)
// =============================================================================

/**
 * App-level operations available through IPC.
 * Each method corresponds to an IPC channel: app:${methodName}
 *
 * These provide application-wide status and utility functions.
 */
export interface AppOperations {
  /** Get current network connectivity status */
  getNetworkStatus: () => Promise<ServiceResult<unknown>>;
}

/**
 * Renderer change-feed bookkeeping (kg:subscribe / kg:unsubscribe).
 * Main process is a no-op acknowledgement; filtering is client-side.
 */
export interface KgChangeOperations {
  subscribe: (params: {
    entityType: string;
    subscriberId: string;
  }) => Promise<ServiceResult<unknown>>;
  unsubscribe: (params: {
    entityType: string;
    subscriberId: string;
  }) => Promise<ServiceResult<unknown>>;
}
