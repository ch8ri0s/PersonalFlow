// SPDX-License-Identifier: EUPL-1.2
/**
 * API Types - Central Export
 *
 * Types specific to IPC communication with the backend.
 * Note: Backend uses snake_case, transformations happen in IPC handlers.
 *
 * Import from specific modules for cleaner imports:
 * - import { ContactListParams } from '@/types/api/requests'
 * - import { BackendContactData } from '@/types/api/responses'
 */

// =============================================================================
// Response Types
// =============================================================================
export type {
  // Generic responses
  IpcResponse,
  IpcPaginatedResponse,
  // Backend contact formats
  BackendEmailEntry,
  BackendPhoneEntry,
  BackendContactData,
  // Backend merge formats
  BackendMergePreview,
  BackendMergeResult,
  BackendValidationResult,
  BackendCanUndoResult,
  BackendUndoResult,
  BackendMergeHistoryList,
  // Export/Import results
  ExportFormat,
  ExportResult,
  ImportResult,
} from './responses';

// =============================================================================
// Request Types
// =============================================================================
export type {
  // Contact requests
  ContactSubmissionData,
  ContactListParams,
  // Company requests
  CompanyListParams,
  // Merge requests
  PreviewMergeParams,
  ExecuteMergeParams,
  ValidateMergeParams,
  GetHistoryParams,
  CreateSnapshotParams,
  // Export/Import options
  ExportOptions,
  ImportOptions,
} from './requests';
