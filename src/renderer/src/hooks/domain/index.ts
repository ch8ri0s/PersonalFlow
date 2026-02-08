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

// Graph Domain
export { useGraphData } from './useGraphData';
export type { EntityNodeData } from './useGraphData';

export { useGraphInteractions } from './useGraphInteractions';

export { useGraphNavigation } from './useGraphNavigation';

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
