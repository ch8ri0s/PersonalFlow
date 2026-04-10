// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Operations Index
 *
 * Central export for all IPC operation type definitions.
 * These types define the contract for type-safe IPC calls.
 */

// Contact Operations
export type {
  ContactOperations,
  ContactEntityOperations,
  BulkOperationItemResult,
  BulkOperationResult,
  BulkDeleteResult,
  BulkExportResult,
  TagOperation,
} from './contactOperations';

// Company Operations
export type {
  CompanyOperations,
  CompanyEntityOperations,
  CompanyDashboardItem,
  CompanyDashboardOptions,
  CompanyExtractionSuggestion,
} from './companyOperations';

// Tag Operations
export type {
  TagOperations,
  TagEntityOperations,
  TagCluster,
  TagRecommendation,
} from './tagOperations';

// Duplicate Detection Operations (Feature: 002-dedup-merge-optimization)
export type {
  DuplicateOperations,
  DuplicateDirectOperations,
  DuplicateEntityType,
  DuplicateGroupStatus,
  DuplicateDecision,
  DuplicateMember,
  DuplicateGroup,
  DuplicateGroupSummary,
  DuplicateBatch,
  BatchQueueItem,
  DuplicateGroupFilters,
  DuplicatePaginationOptions,
  DuplicateDetectionOptions,
  DuplicateScanResult,
} from './duplicateOperations';

// Settings Operations (Architecture Correction Step 4.1)
export type {
  SettingsOperations,
  SettingsDirectOperations,
  DatabaseInfo,
  EncryptionStatus,
} from './settingsOperations';

// Merge Operations (Feature: 002-dedup-merge-optimization)
export type {
  MergeOperations,
  MergeDirectOperations,
  FieldSource,
  MergeFieldValue,
  MergeFieldConflict,
  MergePreview,
  MergeValidationResult,
  MergeResult,
  MergeHistoryEntry,
  EntitySnapshot,
  UndoResult,
  CanUndoResult,
} from './mergeOperations';

// Entity Operations (Architecture Correction Step 4.2)
export type { EntityOperations } from './entityOperations';

// Relation Operations (Architecture Correction Step 4.2)
export type { RelationOperations } from './relationOperations';

// Workflow Operations (Architecture Correction Step 4.2)
export type { WorkflowOperations } from './workflowOperations';
