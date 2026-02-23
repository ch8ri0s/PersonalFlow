// SPDX-License-Identifier: EUPL-1.2
// Window.api interface is already declared in src/renderer/src/types/electron.d.ts
// This provides the comprehensive ElectronAPI interface with all methods

// Re-export main types from database.ts for consistency
export type {
  Contact,
  ContactEmail,
  ContactPhone,
  ContactMeetingId,
  ContactCompany,
  Organization,
} from './database';
// Company type is now handled through KG entities

// Re-export merge field selection types
export type {
  FieldOption,
  RelationOption,
  MergeCandidate,
  MergeFieldSelections,
  MergePreview,
  MergeValidationError,
  MergeValidationResult,
  FieldSelectionOptions,
  MergeFieldSelectionState,
  MergeWithFieldSelectionsRequest,
  MergeWithFieldSelectionsResponse,
  RelationMergeResult,
} from './merge';
