// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — queue one `new_relation` proposal for `link-contacts`, the
 * way `createContactProposal` (`contacts/tools/proposeContact.ts`) queues an
 * `add-contact` one: a dispatcher-routed call is filed `agent:<host_id>` with
 * its provenance stamp in `payload.provenance` and created through the
 * per-session pending cap; the headless path (no caller) keeps the legacy
 * `mcp-agent` source and no cap. Stored with the fixed agent confidence. The
 * repository announces the write (`entity_type: 'suggestion'`). A repository
 * error throws.
 *
 * {@link findQueuedRelationProposal} reads, beside the write, whether the
 * same fact is already waiting (`pending` or `deferred` → `already_pending`)
 * or was dismissed (`dismissed`), as `add-contact` refuses a repeat person.
 * "The same fact" is the 95.1 duplicate rule's matching
 * (`personRelationRules.ts`): the same direction, or the reverse direction
 * with {@link reversePersonRelationType} (symmetric types and
 * `reports_to`↔`manages`; other directed types only match one way).
 *
 * The write itself writes the row and nothing else — no relation is ever
 * created here (AD-23). Approving it in Suggestions runs the `new_relation`
 * applier (`relationProposalApproval.ts`).
 *
 * Every `aiSuggestionRepository` reach (interim, exit: 77.6) lives here,
 * beside the tool; `catalogBindings.test.ts` maps this file to
 * `link-contacts`, so the reach is pinned on its allowlist.
 */

import type { AgentHandlerServices } from '../../catalog/handlerTypes';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
} from '../../../shared/agentSurface/agentProposal';
import {
  reversePersonRelationType,
  type PersonRelationType,
} from '../../../shared/relations/personRelationTypes';
import type { ProposalSource } from '../contacts/contactProposalInput';

/** `payload` of a `new_relation` suggestion, before its provenance stamp. */
export interface RelationProposalPayload {
  from_id: string;
  to_id: string;
  relation_type: PersonRelationType;
  /** The assistant's context, shown on the card and kept on the relation. */
  context?: string;
}

/** The proposal statuses a repeat of the same fact is refused for. */
/** The statuses this file reads; a subset of the repository's `SuggestionStatus`, kept local so plugins import no repository module. */
type SuggestionStatus = 'pending' | 'deferred' | 'dismissed';

const QUEUED_STATUSES: SuggestionStatus[] = ['pending', 'deferred'];

/** Rows read per scan, as `add-contact`'s pending / dismissed scans. */
const RELATION_PROPOSAL_SCAN_LIMIT = 10000;

type FactPayload = Pick<
  RelationProposalPayload,
  'from_id' | 'to_id' | 'relation_type'
>;

/** Whether `stored` holds `fact` under the 95.1 matching (see the header). */
export function holdsSameFact(stored: unknown, fact: FactPayload): boolean {
  if (!stored || typeof stored !== 'object') return false;
  const row = stored as Record<string, unknown>;
  if (
    row.from_id === fact.from_id &&
    row.to_id === fact.to_id &&
    row.relation_type === fact.relation_type
  ) {
    return true;
  }
  const reverse = reversePersonRelationType(fact.relation_type);
  return (
    reverse !== null &&
    row.from_id === fact.to_id &&
    row.to_id === fact.from_id &&
    row.relation_type === reverse
  );
}

/** A queued or dismissed proposal of the same fact, if any. */
export type QueuedRelationProposal =
  | { status: 'already_pending'; suggestion_id: string }
  | { status: 'dismissed' };

/**
 * The `new_relation` proposal, from any source, that already holds `fact`:
 * a waiting one first (its id is named in the answer), then a dismissed one.
 * Null when there is none. A repository error throws (the handler answers
 * a failure and writes nothing).
 */
export async function findQueuedRelationProposal(
  services: Pick<AgentHandlerServices, 'aiSuggestionRepository'>,
  fact: FactPayload
): Promise<QueuedRelationProposal | null> {
  const scan = (status: SuggestionStatus | SuggestionStatus[]) =>
    services.aiSuggestionRepository.findWithOptions({
      status,
      suggestionType: 'new_relation',
      orderBy: 'created_at',
      orderDirection: 'DESC',
      limit: RELATION_PROPOSAL_SCAN_LIMIT,
    });
  const [queued, dismissed] = await Promise.all([
    scan(QUEUED_STATUSES),
    scan('dismissed'),
  ]);
  const waiting = queued.find((row) => holdsSameFact(row.payload, fact));
  if (waiting) return { status: 'already_pending', suggestion_id: waiting.id };
  return dismissed.some((row) => holdsSameFact(row.payload, fact))
    ? { status: 'dismissed' }
    : null;
}

/** What queuing one relation proposal did. */
export type RelationProposalWrite =
  { status: 'created'; suggestion_id: string } | { status: 'pending_cap' };

export async function createRelationProposal(
  services: Pick<AgentHandlerServices, 'aiSuggestionRepository'>,
  payload: RelationProposalPayload,
  source: ProposalSource
): Promise<RelationProposalWrite> {
  const repository = services.aiSuggestionRepository;
  const input = {
    suggestionType: 'new_relation' as const,
    payload: source.agent
      ? { ...payload, provenance: source.agent.provenance }
      : { ...payload },
    confidence: AGENT_PROPOSAL_CONFIDENCE,
    sourceContext: source.sourceContext,
  };
  if (!source.agent) {
    return {
      status: 'created',
      suggestion_id: (await repository.create(input)).id,
    };
  }
  const row = await repository.createWithinPendingCap(input, {
    sourceContext: source.sourceContext,
    sessionId: source.agent.provenance.session_id,
    limit: AGENT_PENDING_CAP,
  });
  return row
    ? { status: 'created', suggestion_id: row.id }
    : { status: 'pending_cap' };
}
