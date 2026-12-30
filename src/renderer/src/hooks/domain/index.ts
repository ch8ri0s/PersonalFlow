// SPDX-License-Identifier: EUPL-1.2
// Domain Hooks - Business logic and domain-specific operations

// Contact Domain
export { useContactForm } from './useContactForm';
export type {
  UseContactFormArgs,
  UseContactFormResult,
} from './useContactForm';

export { useStreamlinedContactForm } from './useStreamlinedContactForm';

// Contact Detail (Feature: 006)
export { useContactDetail, contactDetailKeys } from './useContactDetail';
export { useContactDetailPageData } from './useContactDetailPageData';
export { useContactDetailNameEdit } from './useContactDetailNameEdit';
export {
  useContactNavigation,
  createListContext,
} from './useContactNavigation';
export { useContactNotes, contactNotesKeys } from './useContactNotes';
export { useContactTags, contactTagsKeys } from './useContactTags';
export { useContactDelete } from './useContactDelete';
export type {
  UseContactDeleteOptions,
  UseContactDeleteReturn,
  CascadeImpact,
} from './useContactDelete';

export { useContactBulkOperations } from './useContactBulkOperations';
export type { UseContactBulkOperationsReturn } from './useContactBulkOperations';

// Company Domain
export { useCompanyDetail } from './useCompanyDetail';

export { useCompanyInlineEdit } from './useCompanyInlineEdit';
export type {
  UseCompanyInlineEditOptions,
  UseCompanyInlineEditReturn,
} from './useCompanyInlineEdit';

export { useCompanyIntelligence } from './useCompanyIntelligence';

// Entity Domain
export { useEntityNavigation } from './useEntityNavigation';

export { useEntityNotes } from './useEntityNotes';

// Duplicate Detection Domain
export { useDuplicateDetection } from './useDuplicateDetection';
export { useDuplicateScanProgress } from './useDuplicateScanProgress';
export type { DuplicateScanProgress } from './useDuplicateScanProgress';

export { usePreSaveDuplicateCheck } from './usePreSaveDuplicateCheck';

export { useDuplicateCount } from './useDuplicateCount';

// Graph Domain
// useGraphSeed / useGraphNavigation are deliberately not re-exported:
// importing them through a barrel is banned (Story 86.8), and under rolldown
// (vite 8) a value re-export here places them, and GraphLegend with them, in
// the eager hooks chunk, which fails `npm run check:startup-bundle`. Import
// them from their module paths.
export type { EntityNodeData } from '../../components/RelationshipGraph/types';

export type { SigmaNodeAttributes } from './useGraphSeed';

// Workflow Domain
export { useStreamlinedWorkflow } from './useStreamlinedWorkflow';

// Data Unification
export {
  useUnifiedData,
  useCompanies,
  useContacts,
  useContact,
  useCompany,
} from './useUnifiedData';

// Search (Epic 3)
export { useContactTextSearch } from './useContactTextSearch';
export type {
  UseContactTextSearchOptions,
  UseContactTextSearchReturn,
  ContactSearchResult,
  HighlightRanges,
  HighlightRange,
} from './useContactTextSearch';

export { useNetworkSearch } from './useNetworkSearch';
export type {
  SearchLane,
  SearchError,
  UseNetworkSearchOptions,
  UseNetworkSearchReturn,
} from './useNetworkSearch';

// Last Interaction (Story 3-4)
export { useLastInteraction } from './useLastInteraction';
export type { LastInteraction } from './useLastInteraction';

// Connection Path Finding (Story 3-5)
export { useConnectionPath } from './useConnectionPath';
export type {
  ConnectionPathResult,
  PathRelation,
  UseConnectionPathReturn,
} from './useConnectionPath';

// All Paths Finding (Story 3-7)
export { useAllPaths } from './useAllPaths';
export type {
  PathData,
  UseAllPathsOptions,
  UseAllPathsResult,
} from './useAllPaths';

// Connection Degrees (Story 3-6)
export { useConnectionDegrees } from './useConnectionDegrees';
export type {
  ConnectionDegreeStats,
  ConnectionEntity,
  DegreeConnection,
  ConnectionListResult,
  UseConnectionDegreesReturn,
} from './useConnectionDegrees';

// Navigation History (Story 3-8)
export {
  useNavigationHistory,
  useTrackNavigation,
} from './useNavigationHistory';
export type { NavigationEntry } from './useNavigationHistory';

// Saved Paths / Bookmarks (Story 3-9)
export { useSavedPaths } from './useSavedPaths';
