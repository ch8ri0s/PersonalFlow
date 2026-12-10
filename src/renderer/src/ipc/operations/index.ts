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
export type { TagOperations } from './tagOperations';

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
  AssistantPickerRow,
  AssistantConnectResult,
  AssistantApproveResult,
  ApprovableHostId,
  AssistantRevokeResult,
  AssistantRepairOutcome,
  AssistantRemovalResult,
  AssistantRemovalServerStep,
  AssistantRemovalSkillsStep,
  AssistantRegistrationFailure,
  AssistantRegistrationResult,
} from './settingsOperations';

// Intelligence Operations (Architecture Correction Step 4.4)
export type {
  IntelligenceDirectOperations,
  RelationshipIntelligenceOperations,
  AIHardwareOperations,
} from './intelligenceOperations';

// Suggestion Operations (Architecture Correction Step 4.4)
export type { SuggestionOperations } from './suggestionOperations';

// Graph/Network Operations (Architecture Correction Step 4.5)
export type {
  NavigationDirectOperations,
  BookmarkDirectOperations,
  RelationDirectOperations,
} from './graphOperations';

// Relation invoke operations (kg:relation:*)
export type {
  RelationOperations,
  RelationQueryRow,
} from './relationOperations';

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

// Misc Operations (Architecture Correction Step 4)
export type {
  VersionDirectOperations,
  UserDirectOperations,
  ActivityDirectOperations,
  PrivacyOperations,
  AgentHostGrant,
  AgentActivityEntry,
  AgentActivityPage,
  AgentActivityWeeklyCounter,
  AnalyticsOperations,
  BulkImportOperations,
  ExportOperations,
  ConnectorOperations,
  AppOperations,
  KgChangeOperations,
} from './miscOperations';

// Entity Sensitivity Operations (Story 72.1)
export type {
  SensitivityOperations,
  EntitySensitivity,
  SetSensitivityResult,
} from './sensitivityOperations';
