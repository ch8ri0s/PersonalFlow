// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared approval path for the two injected-applier conflict suggestions —
 * `linkedin_field_conflict` (Story 50.5) and `employment_conflict`
 * (Story 56.3). Both confirm a value that disagreed with the graph and apply
 * it through an injected applier rather than the generic create-entity path:
 * apply → flip to `approved` → announce the contact through the port.
 *
 * Extracted from `SuggestionWorkflowService` (which is at its max-lines cap)
 * as a free function — behaviour is identical to the former private method.
 *
 * Applier-failure or status-flip-failure throws, leaving the suggestion
 * `pending` (data-safe). The contact is announced (AD-28) only after full
 * success; an unwired port (tests / non-electron callers) is the no-op port.
 * The approval itself is announced by the suggestion repository.
 *
 * No extra `entity_created` audit row is written — nothing is created (the
 * contact, and any confirmed company, already exist). `approve()` wrote the
 * `approved` audit entry; applied-field provenance lives on the observation
 * the applier engine wrote (Story 50.5).
 */

import type {
  AISuggestion,
  AISuggestionRepository,
} from '../../../../repositories/AISuggestionRepository';
import type {
  ApprovalResult,
  FieldConflictApplier,
  EmploymentConflictApplier,
} from './SuggestionApproval.types';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from '../../graphChange/GraphChangePort';

export interface ConflictApplierApprovalArgs {
  suggestion: AISuggestion;
  suggestionId: string;
  userId: string;
  applier?: FieldConflictApplier | EmploymentConflictApplier;
  applierName: string;
  label: string;
  broadcastKey: 'entity_id' | 'contact_id';
  suggestionRepo: AISuggestionRepository;
  graphChangePort?: GraphChangePort;
}

export async function approveViaConflictApplier(
  args: ConflictApplierApprovalArgs
): Promise<ApprovalResult> {
  const {
    suggestion,
    suggestionId,
    userId,
    applier,
    applierName,
    label,
    broadcastKey,
    suggestionRepo,
    graphChangePort = NOOP_GRAPH_CHANGE_PORT,
  } = args;

  if (!applier) {
    throw new Error(
      `${applierName} is required to approve a ${label} suggestion`
    );
  }

  const applyResult = await applier(suggestion.payload);
  if (!applyResult.success) {
    throw new Error(
      `Failed to apply ${label}: ${applyResult.error || 'Unknown error'}`
    );
  }

  const approvedSuggestion = await suggestionRepo.approve(suggestionId, userId);
  if (!approvedSuggestion) {
    throw new Error('Failed to update suggestion status');
  }

  // AD-28: announce the contact whose employment / scalars the applier
  // changed (works_at rotation / contact-scalar update / created works_at).
  const contactId = (suggestion.payload as Record<string, unknown>)[
    broadcastKey
  ];
  if (typeof contactId === 'string') {
    graphChangePort.emit({
      entity_type: 'Contact',
      operation: 'updated',
      entity_ids: [contactId],
    });
  }

  return { suggestion: approvedSuggestion };
}
