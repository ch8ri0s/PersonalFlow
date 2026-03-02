// SPDX-License-Identifier: EUPL-1.2
/**
 * Centralized Hooks Exports
 *
 * This file re-exports all hooks from their organized subdirectories.
 * Imports are organized by category for clarity and maintainability.
 *
 * Organization:
 * - app/              Application-wide hooks (theme, settings, analytics)
 * - domain/           Domain-specific reusable hooks (contacts, companies, graph)
 * - ui/               UI utility hooks (click outside, debounce, pagination)
 * - mergeOperations/  Feature-specific merge operation hooks
 */

// ============================================================================
// App-Level Hooks
// ============================================================================
export {
  useTheme,
  useSettings,
  useSidebar,
  useUserProfile,
  useServiceReadiness,
  useStartupOptimization,
  useConnectors,
  useIntegrationStatus,
  useAnalytics,
  usePostHogAnalytics,
  useToast,
  useTranslation,
  truncate,
} from './app';

export type { ToastConfig, PromiseToastMessages } from './app';
export type { UserProfile } from './app';

// ============================================================================
// Domain Hooks
// ============================================================================
export {
  // Contact Domain
  useContactOperations,
  useContactForm,
  useStreamlinedContact,
  useStreamlinedContactForm,

  // Contact Detail (Feature: 006)
  useContactDetail,
  contactDetailKeys,
  useContactNavigation,
  createListContext,
  useContactNotes,
  contactNotesKeys,
  useContactTags,
  contactTagsKeys,
  useContactDelete,

  // Company Domain
  useCompanyOperations,
  useCompanyDetail,
  useCompanyIntelligence,

  // Tag Domain
  useTagOperations,

  // Entity Domain
  useEntityNavigation,
  useEntityNotes,

  // Duplicate Detection Domain
  useDuplicateDetection,
  usePreSaveDuplicateCheck,

  // Graph Domain
  useGraphData,
  useGraphInteractions,
  useGraphNavigation,

  // Workflow Domain
  useStreamlinedWorkflow,

  // Data Unification
  useUnifiedData,
  useCompanies,
  useContacts,
  useContact,
  useCompany,

  // Navigation Tracking (Story 3.8)
  useNavigationHistory,
  useTrackNavigation,
} from './domain';

// Contact Inline Edit (Story 1.3)
export { useContactInlineEdit, useContactUndoKeyboard } from './contacts';
export type {
  UseContactInlineEditOptions,
  UseContactInlineEditReturn,
} from './contacts';

export type {
  // Contact types
  UseContactOperationsReturn,
  UseContactFormArgs,
  UseContactFormResult,
  UseContactDeleteOptions,
  UseContactDeleteReturn,
  CascadeImpact,

  // Company types
  UseCompanyOperationsReturn,

  // Tag types
  UseTagOperationsReturn,

  // Graph types
  EntityNodeData,
} from './domain';

// ============================================================================
// UI Utility Hooks
// ============================================================================
export {
  // Async & State Management
  useAsync,
  useAsyncOperation,

  // Form & Input Utilities
  useDebounce,
  useFormValidation,
  useSettingsSearch,

  // DOM & Browser Utilities
  useClickOutside,
  useIntersectionObserver,
  useKeyPress,
  useLocalStorage,

  // Pagination
  usePagination,

  // Table Utilities
  useColumnPersistence,
  useTableActions,
  useTableState,

  // Modal & Confirmation Utilities
  useConfirmationModal,
  useDeleteConfirmation,
} from './ui';

export type {
  // Async types
  UseAsyncOptions,
  UseAsyncReturn,

  // Form types
  ValidationRule,
  ValidationRules,
  UseFormValidationReturn,

  // DOM types
  UseIntersectionObserverOptions,
  UseKeyPressOptions,

  // Pagination types
  UsePaginationOptions,
  UsePaginationReturn,

  // Table types
  UseTableActionsProps,
  UseTableActionsReturn,
  TableEntity,
  FieldAccessor,
  UseTableStateProps,
  UseTableStateReturn,
} from './ui';

// ============================================================================
// Merge Operations Hooks
// ============================================================================
export {
  useMergeOperations,
  useMergeExecution,
  useMergeHistory,
  useMergePreview,
  useMergeSnapshots,
  useMergeUndo,
} from './mergeOperations';

export type {
  UseMergeOperationsReturn,
  MergePreview,
  MergeResult,
  ValidationResult,
  CanUndoResult,
  UndoResult,
  MergeHistory,
  ContactSnapshot,
  PreviewMergeParams,
  ExecuteMergeParams,
  ValidateMergeParams,
  GetHistoryParams,
  CreateSnapshotParams,
} from './mergeOperations';
