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
  searchWithManualSelection: (
    params: LinkedInSearchWithManualSelectionParams
  ) => Promise<ServiceResult<LinkedInSearchResult>>;
  profileSelected: (
    profile: Record<string, unknown>
  ) => Promise<ServiceResult<void>>;
}
