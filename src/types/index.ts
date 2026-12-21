// SPDX-License-Identifier: EUPL-1.2
// Window.kg is declared in src/renderer/src/types/window.d.ts.
// Typed IPC lives in src/renderer/src/ipc/clients.ts — not window.api.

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
