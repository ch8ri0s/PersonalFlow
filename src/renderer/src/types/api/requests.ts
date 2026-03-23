// SPDX-License-Identifier: EUPL-1.2
/**
 * API Request Types
 *
 * Types for IPC request parameters and payloads.
 * Note: Most request types use camelCase as they're transformed by handlers.
 */

import type { EntityId } from '../domain';

// =============================================================================
// Contact IPC Request Types
// =============================================================================

import type { BackendContactData } from './responses';

/**
 * Contact submission payload (for workflow operations)
 */
export interface ContactSubmissionData {
  streamlinedData: BackendContactData;
  workflowOptions: {
    skipDuplicateCheck: boolean;
    skipCompanyExtraction: boolean;
    backgroundMode: boolean;
  };
}

/**
 * Contact list query parameters
 */
export interface ContactListParams {
  limit?: number;
  offset?: number;
  search?: string;
  tags?: string[];
  companyId?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
}

// =============================================================================
// Company IPC Request Types
// =============================================================================

/**
 * Company list query parameters
 */
export interface CompanyListParams {
  limit?: number;
  offset?: number;
  search?: string;
  industry?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
}

// =============================================================================
// Merge IPC Request Types
// =============================================================================

/**
 * Preview merge request parameters
 */
export interface PreviewMergeParams {
  primaryEntityId: EntityId;
  duplicateEntityIds: EntityId[];
  fieldSelections?: Record<string, { sourceEntityId: string; value: unknown }>;
}

/**
 * Execute merge request parameters
 */
export interface ExecuteMergeParams {
  primaryEntityId: EntityId;
  duplicateEntityIds: EntityId[];
  fieldSelections: Record<string, { sourceEntityId: string; value: unknown }>;
  relationshipHandling?: Record<string, string>;
  mergeStrategy?: string;
  createSnapshot?: boolean;
}

/**
 * Validate merge request parameters
 */
export interface ValidateMergeParams {
  primaryEntityId: EntityId;
  duplicateEntityIds: EntityId[];
  fieldSelections: Record<string, { sourceEntityId: string; value: unknown }>;
}

/**
 * Get merge history request parameters
 */
export interface GetHistoryParams {
  entityId?: EntityId;
  limit?: number;
  offset?: number;
}

/**
 * Create snapshot request parameters
 */
export interface CreateSnapshotParams {
  entityId: EntityId;
  metadata?: Record<string, unknown>;
}

// =============================================================================
// Export/Import Request Types
// =============================================================================

import type { ExportFormat } from './responses';

/**
 * Export options
 */
export interface ExportOptions {
  format: ExportFormat;
  includeRelations?: boolean;
  contactIds?: EntityId[];
}

/**
 * Import options
 */
export interface ImportOptions {
  format: ExportFormat;
  skipDuplicates?: boolean;
  mergeExisting?: boolean;
}
