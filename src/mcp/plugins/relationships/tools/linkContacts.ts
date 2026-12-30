// SPDX-License-Identifier: EUPL-1.2
/**
 * link-contacts tool — Propose how two contacts are related. Story 32.3;
 * Story 95.7 made it a proposal.
 *
 * Nothing is linked before the user accepts (AD-23). In every mode the gate
 * admits (`propose`; `direct` counts as `propose`; `off` never reaches the
 * handler, the gate answers `TOOL_OFF`), the call queues one `ai_suggestions`
 * row of kind `new_relation` (`relationProposal.ts`) and answers `proposed`
 * with its `suggestion_id`. Accepting it in Suggestions creates the relation
 * under the 95.1 rules (`relationProposalApproval.ts`).
 *
 * Refused before any write, in this order:
 * - a type outside the person list — by the schema;
 * - an endpoint that is not a live, in-scope Contact — not found (an id the
 *   scope hides answers exactly like a missing one, Story 72.5);
 * - `from_id === to_id` — `invalid`;
 * - a pair whose fact is already recorded under the 95.1 duplicate rule
 *   (same, reverse or inverse; current or ended) — `already_recorded`, with
 *   the stored relation in `existing` (an endpoint that vanished meanwhile
 *   answers not found, never "not recorded");
 * - the same fact already waiting in Suggestions (`pending` / `deferred`,
 *   any source) — `already_pending`, with its `suggestion_id`;
 * - the same fact dismissed by the user before — `dismissed`.
 * Over the per-session pending cap — `pending_cap`.
 *
 * `origin` (optional, like `propose-contact`'s) is stamped on the
 * provenance and shown on the card; absent or unknown, `pasted_content`.
 */

import { LINK_CONTACTS } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { errorResponse, recordNotFoundResponse } from '../../../utils';
import {
  proposed,
  refused,
  writeResultResponse,
} from '../../../catalog/writeResults';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import { HANDLER_FAILED_MESSAGE } from '../../../../shared/agentSurface/agentSurfaceTypes';
import type { PersonRelationType } from '../../../../shared/relations/personRelationTypes';
import type { PersonDuplicateRefusal } from '../../../../services/kg/validation/RelationshipValidator.types';
import { proposalSource } from '../../contacts/contactProposalInput';
import {
  createRelationProposal,
  findQueuedRelationProposal,
} from '../relationProposal';

interface LoadedContact {
  id: string;
  name: string;
}

/** Load a Contact entity, or null when missing / not a Contact. */
async function loadContact(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  entity_id: string
): Promise<LoadedContact | 'missing' | null> {
  try {
    // Story 72.5: read through the agent scope. Nothing visible → 'missing'
    // (answered like the pre-check); a visible non-Contact → null.
    const entity = await services.agentReadService.getEntity(scope, entity_id);
    if (!entity) return 'missing';
    if (entity.type !== 'Contact') return null;
    const p = entity.properties || {};
    const name = `${p.first_name || ''} ${p.last_name || ''}`.trim();
    return { id: entity_id, name: name || entity.name || entity_id };
  } catch {
    return null;
  }
}

const PROPOSED_MESSAGE =
  'Queued for review in PersonalFLOW → Suggestions. Nothing is linked until the user accepts it: tell them the link is waiting for their approval, not that it was added.';

const SELF_MESSAGE =
  'A contact cannot be linked to itself. Nothing was proposed.';

const ALREADY_RECORDED_MESSAGE =
  'Already recorded: these two contacts are already linked this way (`existing`; it may have ended). Nothing was proposed; do not re-propose it.';

const ALREADY_PENDING_MESSAGE =
  'The same link is already waiting for the user in the Suggestions Inbox (`suggestion_id`). Not re-proposed.';

const DISMISSED_MESSAGE =
  'The user dismissed this link before. Not proposed; tell the user, who can add it in PersonalFLOW if they changed their mind.';

const PENDING_CAP_MESSAGE =
  'This session already has the maximum number of proposals waiting for the user. Not proposed; ask the user to review the Suggestions Inbox first.';

/** A genuine failure: logged by error name only (no contact data). */
function linkContactsFailure(cause: unknown) {
  const name =
    cause instanceof Error ? cause.name : `service error (${typeof cause})`;
  // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
  console.error(`[agent] link-contacts failed: ${name}`);
  return errorResponse(HANDLER_FAILED_MESSAGE);
}

type ToolResponse = ReturnType<typeof writeResultResponse>;

type Endpoints = { from: LoadedContact; to: LoadedContact };

/** Both endpoints as visible Contacts, or the not-found answer. */
async function loadEndpoints(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  from_id: string,
  to_id: string
): Promise<Endpoints | { refusal: ToolResponse }> {
  const [from, to] = await Promise.all([
    loadContact(services, scope, from_id),
    loadContact(services, scope, to_id),
  ]);
  for (const [id, loaded] of [
    [from_id, from],
    [to_id, to],
  ] as const) {
    if (loaded === 'missing') return { refusal: recordNotFoundResponse(id) };
    if (!loaded) {
      return { refusal: errorResponse(`Contact not found: ${id}`) };
    }
  }
  return { from: from as LoadedContact, to: to as LoadedContact };
}

/** `already_recorded`, naming the stored relation with the loaded names. */
function alreadyRecordedResponse(
  existing: PersonDuplicateRefusal,
  endpoints: Endpoints
): ToolResponse {
  const ref = (id: string) => ({
    id,
    name: id === endpoints.from.id ? endpoints.from.name : endpoints.to.name,
  });
  return writeResultResponse(
    refused('already_recorded', {
      existing: {
        type: existing.relation_type,
        from: ref(existing.from_entity_id),
        to: ref(existing.to_entity_id),
        ended: existing.is_ended,
      },
      message: ALREADY_RECORDED_MESSAGE,
    })
  );
}

/**
 * The refusal for a proposal that must not be queued — self, already
 * recorded (or an endpoint gone meanwhile), already waiting, dismissed — or
 * null when it may be.
 */
async function refusalBeforeWrite(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  fact: { from_id: string; to_id: string; relation_type: PersonRelationType },
  endpoints: Endpoints
): Promise<ToolResponse | null> {
  const { from_id, to_id, relation_type } = fact;
  if (from_id === to_id) {
    return writeResultResponse(refused('invalid', { message: SELF_MESSAGE }));
  }
  const recorded = await services.agentReadService.findRecordedPersonFact(
    scope,
    { from_id, to_id, type: relation_type }
  );
  if (recorded && 'missing' in recorded) {
    return recordNotFoundResponse(recorded.missing);
  }
  if (recorded) return alreadyRecordedResponse(recorded.existing, endpoints);

  const queued = await findQueuedRelationProposal(services, fact);
  if (queued?.status === 'already_pending') {
    return writeResultResponse(
      refused('already_pending', {
        suggestion_id: queued.suggestion_id,
        message: ALREADY_PENDING_MESSAGE,
      })
    );
  }
  return queued
    ? writeResultResponse(refused('dismissed', { message: DISMISSED_MESSAGE }))
    : null;
}

export function createLinkContactsHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof LINK_CONTACTS> {
  // Every admitted mode proposes: `direct` counts as `propose` (AD-23).
  return async (args, { scope, caller }) => {
    try {
      const { from_id, to_id, type } = args;
      const context = args.context?.trim() || undefined;

      const endpoints = await loadEndpoints(services, scope, from_id, to_id);
      if ('refusal' in endpoints) return endpoints.refusal;

      const fact = { from_id, to_id, relation_type: type };
      const refusal = await refusalBeforeWrite(
        services,
        scope,
        fact,
        endpoints
      );
      if (refusal) return refusal;

      const write = await createRelationProposal(
        services,
        { ...fact, ...(context && { context }) },
        proposalSource(LINK_CONTACTS.name, args.origin, caller)
      );
      if (write.status === 'pending_cap') {
        return writeResultResponse(
          refused('pending_cap', { message: PENDING_CAP_MESSAGE })
        );
      }
      return writeResultResponse(
        proposed(write.suggestion_id, {
          proposal: {
            type,
            from: endpoints.from,
            to: endpoints.to,
            context: context ?? null,
          },
          message: PROPOSED_MESSAGE,
        })
      );
    } catch (error) {
      return linkContactsFailure(error);
    }
  };
}
