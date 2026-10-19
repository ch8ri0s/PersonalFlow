// SPDX-License-Identifier: EUPL-1.2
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

export { default as ContactIntelligencePanel } from './ContactIntelligencePanel';
export { default as GmailSuggestionsPanel } from './GmailSuggestionsPanel';
export { default as DuplicateContactsPanel } from './DuplicateContactsPanel';
export { default as ContactEnhancementPanel } from './ContactEnhancementPanel';
export { default as ProfileDataPanel } from './ProfileDataPanel';
export { default as ProfileGapsPanel } from './ProfileGapsPanel';
export type { ProfileGapActions } from './ProfileGapsPanel';
export { default as GmailContactModal } from './GmailContactModal';
export { default as DuplicateMergeModal } from './DuplicateMergeModal';
export * from './hooks';
export * from './types';
