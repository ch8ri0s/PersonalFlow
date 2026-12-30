// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — the one applier of a `new_relation` suggestion: a person
 * relation an assistant proposed with `link-contacts`.
 *
 * Accepting it creates the relation through the relationship facade, under
 * every 95.1 rule (`RelationshipValidator`: person types only, two Contacts,
 * one row per fact), with the assistant's context in `properties.context`
 * and `ctx.actor` as `created_by` — `agent:<host_id>` for an assistant's
 * proposal, the reviewer otherwise, as every applier stamps since 77.6 (the
 * reviewer stays `reviewed_by`). The facade announces both
 * endpoints, so both profiles refresh once the approval commits.
 *
 * - The fact already recorded (added in the app meanwhile, or ended): the
 *   suggestion is approved with no relation written, the outcome carries the
 *   stored relation as `duplicate` (worded by the app like the 95.2 notice)
 *   and the payload keeps it as `accepted_as_duplicate`, so the card still
 *   says so on the Approved tab.
 * - Any other refusal, or a malformed payload, throws: the approval rolls
 *   back and the suggestion stays pending, showing the error.
 */
import {
  DUPLICATE_RELATION_CODE,
  isPersonRelationType,
  type PersonRelationType,
} from '../../../../shared/relations/personRelationTypes';
import type { PersonDuplicateRefusal } from '../../validation/RelationshipValidator.types';
import { createdRow, type SuggestionApplier } from './applierPrimitives';

/** The `new_relation` payload, as `link-contacts` writes it. */
export interface RelationProposal {
  from_id: string;
  to_id: string;
  relation_type: PersonRelationType;
  context?: string;
}

/** Payload key that marks a proposal accepted as a no-op duplicate. */
export const ACCEPTED_AS_DUPLICATE_KEY = 'accepted_as_duplicate';

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** The proposal in `payload`, or a throw naming what is missing. */
export function readRelationProposal(
  payload: Record<string, unknown>
): RelationProposal {
  const { from_id, to_id, relation_type, context } = payload;
  if (!nonEmpty(from_id) || !nonEmpty(to_id)) {
    throw new Error('new_relation suggestion missing from_id or to_id');
  }
  if (!isPersonRelationType(relation_type)) {
    throw new Error('new_relation suggestion has no person relation type');
  }
  return {
    from_id,
    to_id,
    relation_type,
    ...(nonEmpty(context) && { context: context.trim() }),
  };
}

/** The stored relation of a duplicate refusal, or null. */
function duplicateRefusal(result: {
  code?: number | string;
  details?: unknown;
}): PersonDuplicateRefusal | null {
  if (result.code !== DUPLICATE_RELATION_CODE) return null;
  const details = result.details as Partial<PersonDuplicateRefusal> | null;
  if (!details || typeof details !== 'object') return null;
  return nonEmpty(details.from_entity_id) &&
    nonEmpty(details.to_entity_id) &&
    isPersonRelationType(details.relation_type) &&
    typeof details.is_ended === 'boolean'
    ? {
        from_entity_id: details.from_entity_id,
        from_name: details.from_name ?? null,
        to_entity_id: details.to_entity_id,
        to_name: details.to_name ?? null,
        relation_type: details.relation_type,
        is_ended: details.is_ended,
      }
    : null;
}

export const relationProposalApplier: SuggestionApplier = async (ctx) => {
  const proposal = readRelationProposal(ctx.suggestion.payload);
  const { relationshipService } = ctx.deps;
  if (!relationshipService) {
    throw new Error(
      'relationshipService is required to approve a new_relation suggestion'
    );
  }

  const result = await relationshipService.createRelation({
    from: proposal.from_id,
    to: proposal.to_id,
    type: proposal.relation_type,
    properties: proposal.context ? { context: proposal.context } : {},
    source: 'suggestion_approval',
    // The user accepted the link: the relation is theirs.
    userId: ctx.actor,
  });
  if (result.success && result.data) {
    return {
      result: { relation: result.data },
      touched: [createdRow(result.data.id)],
    };
  }

  const duplicate = duplicateRefusal(result);
  if (duplicate) {
    return {
      result: { duplicate },
      touched: [],
      payload_patch: { [ACCEPTED_AS_DUPLICATE_KEY]: duplicate },
    };
  }
  throw new Error(
    `Failed to create the proposed relation: ${result.error || 'Unknown error'}`
  );
};
