// SPDX-License-Identifier: EUPL-1.2
/**
 * API Response Types
 *
 * Types for IPC responses and backend data formats.
 * Note: Backend uses snake_case, transformations happen in IPC handlers.
 */

import type { ServiceResult, PaginatedResult } from '../domain';
import type { MergeHistory } from '../domain/merge';

// =============================================================================
// Generic IPC Response Types
// =============================================================================

/**
 * Generic IPC response wrapper (matches backend ServiceResult)
 */
export type IpcResponse<T> = ServiceResult<T>;

/**
 * Paginated IPC response
 */
export type IpcPaginatedResponse<T> = ServiceResult<PaginatedResult<T>>;

// =============================================================================
// Backend Contact Data Formats (snake_case)
// =============================================================================

/**
 * Backend email entry format (snake_case)
 */
export interface BackendEmailEntry {
  address: string;
  type: string;
  is_primary: boolean;
  is_verified: boolean;
}

/**
 * Backend phone entry format (snake_case)
 */
export interface BackendPhoneEntry {
  number: string;
  type: string;
  is_primary: boolean;
  country_code: string;
}

/**
 * Backend contact data format (snake_case)
 */
export interface BackendContactData {
  first_name: string;
  last_name: string;
  job_title: string;
  notes: string;
  emails: BackendEmailEntry[];
  phones: BackendPhoneEntry[];
  meeting_ids: string[];
  linkedin_url?: string;
  company?: string;
  company_id?: string;
}

// =============================================================================
// Backend Merge Response Formats (snake_case)
// =============================================================================

/**
 * Backend merge preview format (snake_case)
 */
export interface BackendMergePreview {
  primary_entity: unknown;
  duplicate_entities: unknown[];
  field_comparisons: Array<{
    field_name: string;
    values: Array<{
      entity_id: string;
      value: unknown;
      source: 'primary' | 'duplicate';
    }>;
    recommended_source: string;
    confidence: number;
  }>;
  relationship_summary: {
    emails: number;
    phones: number;
    companies: number;
    addresses: number;
    social_profiles: number;
    total: number;
  };
  warnings: string[];
}

/**
 * Backend merge result format (snake_case)
 */
export interface BackendMergeResult {
  merged_entity: unknown;
  merge_history_id: string;
  snapshot_ids: string[];
  deleted_entity_ids: string[];
  relationships_transferred: number;
}

/**
 * Backend validation result format (snake_case)
 */
export interface BackendValidationResult {
  is_valid: boolean;
  errors: string[];
  warnings: string[];
  field_issues: Array<{
    field_name: string;
    issue: string;
    severity: 'error' | 'warning';
  }>;
}

/**
 * Backend can undo result format (snake_case)
 */
export interface BackendCanUndoResult {
  can_undo: boolean;
  reason?: string;
  expires_at?: string;
}

/**
 * Backend undo result format (snake_case)
 */
export interface BackendUndoResult {
  restored_entities: unknown[];
  deleted_merged_entity_id: string;
  relationships_restored: number;
}

/**
 * Backend merge history list format (snake_case)
 */
export interface BackendMergeHistoryList {
  history: MergeHistory[];
  total_count: number;
  has_more: boolean;
}

// =============================================================================
// Export/Import Result Types
// =============================================================================

/**
 * Export format options
 */
export type ExportFormat = 'csv' | 'json' | 'vcard';

/**
 * Export result
 */
export interface ExportResult {
  filePath: string;
  count: number;
  format: ExportFormat;
}

/**
 * Import result
 */
export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}
