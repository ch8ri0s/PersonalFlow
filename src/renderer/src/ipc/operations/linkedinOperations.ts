// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn IPC Operations
 *
 * Type definitions for linkedin:* IPC channels handled by
 * src/plugins/linkedin/handlers/linkedinHandlers.ts.
 *
 * Channel pattern: linkedin:${methodName}
 *
 * Architecture Correction — typed IPC client for LinkedIn.
 */

import type { ServiceResult } from '../createIPCClient';

export interface LinkedInStatus {
  connected: boolean;
  extensionInstalled?: boolean;
  [key: string]: unknown;
}

export interface LinkedInSearchResult {
  [key: string]: unknown;
}

/**
 * Story 57.2 — aggregate capture-diagnostics snapshot the extension pushes
 * to the app. Already camelCase on the wire: the LinkedIn client runs with
 * transforms disabled (see below), so the main-process handler emits
 * camelCase itself rather than relying on a boundary rename.
 */
export interface CaptureDiagnostics {
  /** Wire-contract version of the pushed snapshot (currently always 1). */
  schemaVersion: number;
  /** Number of captures the counts below are computed over. */
  window: number;
  counts: { voyager: number; dom: number; manualEdit: number };
  /** Raw failure count. The RATE is derived in the renderer
   * (`computeSelectorFailureRate`) — deliberately not sent, so a
   * precomputed rate can never disagree with the counts. */
  selectorFailures: number;
  queueDepth: number;
  overflow: {
    totalDropped: number;
    lastDroppedCount: number;
    lastOverflowAt: number | null;
  };
  /** Server-stamped arrival time (epoch ms) — the extension clock is not trusted. */
  receivedAt: number;
}

export interface LinkedInSearchWithManualSelectionParams {
  query?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  [key: string]: unknown;
}

/**
 * LinkedIn operations (linkedin:*).
 *
 * Backend schemas generally expect camelCase keys; callers pass them
 * verbatim. The client is created with transforms disabled to avoid
 * corrupting the shape.
 */
export interface LinkedInOperations {
  getStatus: () => Promise<ServiceResult<LinkedInStatus>>;
  startOAuth: () => Promise<ServiceResult<{ url?: string }>>;
  completeOAuth: (params: {
    code: string;
    state?: string;
  }) => Promise<ServiceResult<LinkedInStatus>>;
  disconnect: () => Promise<ServiceResult<void>>;
  getUserProfile: () => Promise<ServiceResult<Record<string, unknown>>>;
  getConnections: (params?: {
    limit?: number;
  }) => Promise<ServiceResult<Record<string, unknown>[]>>;

  openExtensionFolder: () => Promise<ServiceResult<{ path?: string }>>;
  /**
   * Latest capture-diagnostics snapshot, or `null` when the extension has
   * never reported (or the stored blob no longer validates). Story 57.2.
   */
  getCaptureDiagnostics: () => Promise<
    ServiceResult<CaptureDiagnostics | null>
  >;
  searchWithManualSelection: (
    params: LinkedInSearchWithManualSelectionParams
  ) => Promise<ServiceResult<LinkedInSearchResult>>;
  profileSelected: (
    profile: Record<string, unknown>
  ) => Promise<ServiceResult<void>>;
  getApiPort: () => Promise<ServiceResult<{ port?: number }>>;
  healthCheck: () => Promise<ServiceResult<{ status?: string }>>;
  /**
   * Profile scrape. The handler historically accepted a bare URL string
   * (not `{ url }`); the client forwards that single argument as-is.
   */
  enrichProfile: (url: string) => Promise<ServiceResult<unknown>>;
  clearCredentials: () => Promise<ServiceResult<void>>;
  'manual-login': () => Promise<ServiceResult<unknown>>;
}
