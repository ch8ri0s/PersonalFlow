// SPDX-License-Identifier: EUPL-1.2
/**
 * Re-export shim — Phase 2.9 split.
 *
 * The 792-LOC `SuggestionApprovalService` god-service was decomposed
 * into four sub-services under `./suggestionApproval/` (Query,
 * Workflow, Audit, Blocklist) plus a `SuggestionApprovalServiceFacade`
 * that composes them. Existing import sites keep working through the
 * alias below.
 */

export { SuggestionApprovalServiceFacade as SuggestionApprovalService } from './suggestionApproval/SuggestionApprovalServiceFacade';
export type {
  ApprovalResult,
  BulkOperationResult,
  SuggestionCounts,
} from './suggestionApproval/SuggestionApproval.types';
