// SPDX-License-Identifier: EUPL-1.2
// Domain Hooks - Business logic and domain-specific operations

// Contact Domain
export { useContactOperations } from './useContactOperations';
export type { UseContactOperationsReturn } from './useContactOperations';

export { useContactForm } from './useContactForm';
export type {
  UseContactFormArgs,
  UseContactFormResult,
} from './useContactForm';

export { useStreamlinedContact } from './useStreamlinedContact';

export { useStreamlinedContactForm } from './useStreamlinedContactForm';

// Contact Detail (Feature: 006)
export { useContactDetail, contactDetailKeys } from './useContactDetail';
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
export { useCompanyOperations } from './useCompanyOperations';
export type { UseCompanyOperationsReturn } from './useCompanyOperations';

export { useCompanyDetail } from './useCompanyDetail';

export { useCompanyInlineEdit } from './useCompanyInlineEdit';
export type {
  UseCompanyInlineEditOptions,
  UseCompanyInlineEditReturn,
} from './useCompanyInlineEdit';

export { useCompanyIntelligence } from './useCompanyIntelligence';

// Tag Domain
export { useTagOperations } from './useTagOperations';
export type { UseTagOperationsReturn } from './useTagOperations';

// Entity Domain
export { useEntityNavigation } from './useEntityNavigation';

export { useEntityNotes } from './useEntityNotes';

// Duplicate Detection Domain
export { useDuplicateDetection } from './useDuplicateDetection';

export { usePreSaveDuplicateCheck } from './usePreSaveDuplicateCheck';

export { useDuplicateCount } from './useDuplicateCount';

// Graph Domain
export { useGraphData } from './useGraphData';
export type { EntityNodeData } from './useGraphData';

export { useGraphInteractions } from './useGraphInteractions';

export { useGraphNavigation } from './useGraphNavigation';

export { useGraphSeed } from './useGraphSeed';
export type { SigmaNodeAttributes, GraphSeedMode } from './useGraphSeed';

export { useNeighborCount } from './useNeighborCount';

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

export { useSemanticSearch } from './useSemanticSearch';
export type {
  SemanticSearchOptions,
  SemanticSearchResult,
  UseSemanticSearchReturn,
} from './useSemanticSearch';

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

// Tag Recommendations (Intelligence)
export { useTagRecommendations } from './useTagRecommendations';
export type { UseTagRecommendationsReturn } from './useTagRecommendations';
