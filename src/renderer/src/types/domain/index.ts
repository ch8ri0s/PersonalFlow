// SPDX-License-Identifier: EUPL-1.2
/**
 * Domain Types - Central Export
 *
 * This is the canonical source of truth for all domain entity types.
 * Import from here instead of individual files for convenience.
 */

// =============================================================================
// Base Types
// =============================================================================
export type { EntityId } from './base';
export type {
  BaseEntity,
  TrackedEntity,
  ServiceResult,
  PaginationParams,
  SortParams,
  ListQueryParams,
  PaginatedResult,
  SearchParams,
  ApiResponse,
} from './base';

// =============================================================================
// Contact Types
// =============================================================================
export type {
  // Entity types
  Contact,
  ContactSummary,
  // Contact method types (full)
  ContactEmail,
  ContactPhone,
  ContactMeetingId,
  ContactAddress,
  // Contact method types (simplified for forms)
  EmailEntry,
  PhoneEntry,
  ContactMethodEntry,
  MeetingIdEntry,
  // Form types
  ContactFormData,
  StreamlinedContactData,
  ContactInitialData,
  // Input types
  CreateContactInput,
  UpdateContactInput,
  // Response types
  ContactResponse,
  ContactUpdateResponse,
  ContactCreateResponse,
  // Related types
  ContactNote,
  ContactRelationship,
  EnhancementResult,
} from './contact';

// Conversion utilities
export {
  convertStringArrayToContactEmails,
  convertStringArrayToContactPhones,
  convertMeetingIdsToContactMeetingIds,
} from './contact';

// =============================================================================
// Company Types
// =============================================================================
export type {
  Company,
  CompanySummary,
  Organization,
  CreateCompanyInput,
  UpdateCompanyInput,
  CompanyResponse,
  EmploymentDetails,
} from './company';

// =============================================================================
// Tag Types
// =============================================================================
export type {
  Tag,
  TagSummary,
  CreateTagInput,
  UpdateTagInput,
  TagResponse,
} from './tag';

// =============================================================================
// Note Types
// =============================================================================
export type {
  Note,
  NoteSummary,
  CreateNoteInput,
  UpdateNoteInput,
  NoteResponse,
} from './note';

// =============================================================================
// Merge/Deduplication Types
// =============================================================================
export type {
  // Duplicate detection
  DuplicateContact,
  DuplicateAnalysisDetails,
  DuplicateCheckResult,
  // Merge selections
  FieldSource,
  MergeSelections,
  FieldSelections,
  // Workflow
  MergeAction,
  MergeStrategy,
  RelationshipHandling,
  WorkflowOptions,
  ConfirmationData,
  // Preview
  FieldComparison,
  RelationshipSummary,
  MergePreview,
  // Results
  MergeResult,
  MergeValidationResult,
  // History
  ContactSnapshot,
  MergeHistory,
  MergeHistoryList,
  // Undo
  CanUndoResult,
  UndoResult,
  // Config
  DeduplicationServiceConfig,
} from './merge';

// =============================================================================
// SavedPath Types (Story 3-9)
// =============================================================================
export type {
  SavedPath,
  SavedPathSummary,
  SavedPathProperties,
  PathEndpoint,
  CreateSavedPathInput,
  UpdateSavedPathInput,
  PathValidationResult,
  SavedPathResponse,
  SavedPathListResponse,
} from './savedPath';
