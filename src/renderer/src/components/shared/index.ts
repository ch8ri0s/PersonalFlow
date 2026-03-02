// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared components that can be used across multiple table implementations
 */

export { EditableCell, type EditableCellProps } from './EditableCell';
export { InlineEditField, type InlineEditFieldProps } from './InlineEditField';
export {
  HighlightedText,
  type HighlightedTextProps,
  type HighlightRange,
} from './HighlightedText';

export {
  RelevanceIndicator,
  RelevanceBadge,
  FallbackWarning,
  type RelevanceIndicatorProps,
  type RelevanceBadgeProps,
  type FallbackWarningProps,
} from './RelevanceIndicator';

// Story 3-4: Last Interaction Date
export {
  LastInteractionDate,
  type LastInteractionDateProps,
} from './LastInteractionDate';

// Entity Info Components
export { EntityInfoField, type EntityInfoFieldProps } from './EntityInfoField';
export {
  EntityInfoSection,
  type EntityInfoSectionProps,
} from './EntityInfoSection';
export {
  EntityMetadataCard,
  type EntityMetadataCardProps,
} from './EntityMetadataCard';

// Story 3-5: Connection Path Visualization
export {
  ConnectionPath,
  type ConnectionPathProps,
  type PathEntity,
  type PathRelation,
} from './ConnectionPath';

// Story 3-7: Alternate Path Selector
export {
  AlternatePathSelector,
  type AlternatePathSelectorProps,
} from './AlternatePathSelector';
