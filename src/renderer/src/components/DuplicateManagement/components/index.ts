// SPDX-License-Identifier: EUPL-1.2
export { EntityCard } from './EntityCard';
export { EntityCardsSection } from './EntityCardsSection';
export { FieldValue, formatEmail, formatPhone } from './FieldValue';
export { FieldComparisonRow } from './FieldComparisonRow';
export { ComparisonTable } from './ComparisonTable';
export { ComparisonHeader } from './ComparisonHeader';
export { ComparisonActions } from './ComparisonActions';
export { RelationshipSettingsPanel } from './RelationshipSettingsPanel';
export { HelpText } from './HelpText';
export { MergeReviewFieldRow } from './MergeReviewFieldRow';
export { MergeReviewStarButton } from './MergeReviewStarButton';
export { fieldNameToLabel, FIELD_ORDER } from './fieldUtils';
export type { FieldComparison } from './FieldComparisonRow';

// Batch review components
export {
  BatchReviewError,
  BatchReviewLoading,
  BatchReviewNoSession,
  BatchReviewComplete,
} from './BatchReviewStates';
export {
  BatchReviewHeader,
  BatchReviewNavigation,
} from './BatchReviewControls';

// Duplicate list components
export {
  DuplicateListError,
  DuplicateListLoading,
  DuplicateListEmpty,
} from './DuplicateListStates';
export {
  DuplicateListFilters,
  DuplicateListPagination,
} from './DuplicateListControls';
export { DuplicateGroupCard } from './DuplicateGroupCard';

// N-way merge field selection components (Feature: 004)
export { FieldSelectionPanel } from './FieldSelectionPanel';
export { EmailPhoneSelector } from './EmailPhoneSelector';
export { MeetingSelector } from './MeetingSelector';
