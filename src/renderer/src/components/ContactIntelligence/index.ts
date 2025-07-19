/**
 * Contact Intelligence Module
 * 
 * This module provides a complete contact intelligence system with:
 * - Contact enhancement (LinkedIn/Wikipedia data)
 * - Duplicate detection and merging
 * - Gmail contact suggestions
 * - Advanced analytics and tracking
 * 
 * The module is broken down into focused components following SRP:
 * - hooks/ - Custom React hooks for business logic
 * - components/ - Reusable UI components (TBD)
 * - utils/ - Utility functions and helpers
 * - types/ - TypeScript type definitions
 */

// Main component (original mega-file, to be replaced)
export { default as ContactIntelligencePanel } from './ContactIntelligencePanel';

// Custom hooks for business logic
export {
  useContactEnhancement,
  useDuplicateDetection,
  useGmailSuggestions,
  useContactModalState,
  useContactNameParsing,
  useContactIntelligenceAnalytics
} from './hooks';

// Utility functions
export * as ContactIntelligenceUtils from './utils/contactIntelligenceUtils';

// Type definitions
export type {
  // Main component props
  ContactIntelligencePanelProps,
  
  // Data types
  DuplicateContact,
  GmailContactSuggestion,
  LinkedInProfileData,
  WikipediaData,
  PublicProfileData,
  
  // State types
  EnhancementState,
  ContactEnhancementData,
  DuplicateDetectionState,
  GmailSuggestionsState,
  ModalState,
  ContactModalStates,
  
  // Hook return types
  UseContactEnhancementReturn,
  UseDuplicateDetectionReturn,
  UseGmailSuggestionsReturn,
  UseContactModalStateReturn,
  UseContactNameParsingReturn,
  UseContactIntelligenceAnalyticsReturn,
  
  // UI component types
  BadgeProps,
  ContactAvatarProps,
  ActionButtonGroupProps,
  
  // Utility function types
  ConfidenceColorFunction,
  FormatLastContactFunction,
  FormatRelevanceScoreFunction,
  GetFrequencyBadgeFunction,
  GetRelevanceBadgeFunction,
  
  // Configuration
  ContactIntelligenceConfig,
  AnalyticsEventData
} from './types/contactIntelligenceTypes';