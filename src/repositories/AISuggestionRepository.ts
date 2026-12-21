// SPDX-License-Identifier: EUPL-1.2
/**
 * Re-export shim — Phase 2.8 split.
 *
 * The 781-LOC `AISuggestionRepository` god-class was decomposed into
 * three sub-repositories under `./aiSuggestion/` (CRUD+workflow, Query,
 * Audit) plus an `AISuggestionRepositoryFacade` that composes them.
 * Existing import sites (14 across handlers, services, plugins, and
 * composition adapters) keep working through the alias below.
 */

export { AISuggestionRepositoryFacade as AISuggestionRepository } from './aiSuggestion/AISuggestionRepositoryFacade';
export type {
  AISuggestion,
  AISuggestionAudit,
  AISuggestionRow,
  ApprovalAuditRowInput,
  AuditAction,
  CreateSuggestionInput,
  PendingCap,
  SuggestionQueryOptions,
  SuggestionStatus,
  SuggestionType,
} from './aiSuggestion/AISuggestion.types';
