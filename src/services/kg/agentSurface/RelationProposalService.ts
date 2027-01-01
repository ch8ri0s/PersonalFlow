// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationProposalService (Story 95.7) — the `new_relation` proposals
 * `link-contacts` queues, behind the service layer (AD-18), the way
 * `createContactProposal` (`mcp/plugins/contacts/tools/proposeContact.ts`)
 * queues an `add-contact` one.
 *
 * {@link RelationProposalService.findQueuedProposal} reads whether the same
 * fact is already waiting (`pending` or `deferred` → `already_pending`) or
 * was dismissed (`dismissed`), as `add-contact` refuses a repeat person.
 * "The same fact" is the 95.1 duplicate rule's matching
 * (`personRelationRules.ts`): the same direction, or the reverse direction
 * with {@link reversePersonRelationType} (symmetric types and
 * `reports_to`↔`manages`; other directed types only match one way). The
 * repository narrows the rows to the pair in SQL; {@link holdsSameFact}
 * confirms type and direction.
 *
 * {@link RelationProposalService.propose} writes the row and nothing else —
 * no relation is ever created here (AD-23). A dispatcher-routed call is
 * filed `agent:<host_id>` with its provenance stamp in `payload.provenance`
 * and created through the per-session pending cap; the headless path (no
 * agent stamp) keeps the legacy `mcp-agent` source and no cap. Stored with
 * the fixed agent confidence. The repository facade announces the write
 * (`entity_type: 'suggestion'`). A repository error throws. Approving the
 * row in Suggestions runs the `new_relation` applier
 * (`workflows/suggestionApproval/relationProposalApproval.ts`).
 */

import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type { AgentProposalStamp } from '../integrations/ContactSuggestionPipeline';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
} from '../../../shared/agentSurface/agentProposal';
import {
  reversePersonRelationType,
  type PersonRelationType,
} from '../../../shared/relations/personRelationTypes';

/** `payload` of a `new_relation` suggestion, before its provenance stamp. */
export interface RelationProposalPayload {
  from_id: string;
  to_id: string;
  relation_type: PersonRelationType;
  /** The assistant's context, shown on the card and kept on the relation. */
  context?: string;
}

/** The fact a proposal holds: its endpoints, direction and type. */
export type RelationProposalFact = Pick<
  RelationProposalPayload,
  'from_id' | 'to_id' | 'relation_type'
>;

/** Where a proposal is filed, and its agent stamp when dispatcher-routed. */
export interface RelationProposalSource {
  sourceContext: string;
  agent?: AgentProposalStamp;
}

/** A queued or dismissed proposal of the same fact. */
export type QueuedRelationProposal =
  | { status: 'already_pending'; suggestion_id: string }
  | { status: 'dismissed' };

/** What queuing one relation proposal did. */
export type RelationProposalWrite =
  { status: 'created'; suggestion_id: string } | { status: 'pending_cap' };

/** The proposal statuses a repeat of the same fact is refused for. */
const QUEUED_STATUSES = ['pending', 'deferred'] as const;

/** Whether `stored` holds `fact` under the 95.1 matching (see the header). */
export function holdsSameFact(
  stored: unknown,
  fact: RelationProposalFact
): boolean {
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

export interface RelationProposalServiceDeps {
  suggestionRepository: Pick<
    AISuggestionRepository,
    'findNewRelationsBetween' | 'create' | 'createWithinPendingCap'
  >;
}

export class RelationProposalService {
  private readonly repository: RelationProposalServiceDeps['suggestionRepository'];

  constructor(deps: RelationProposalServiceDeps) {
    this.repository = deps.suggestionRepository;
  }

  /**
   * The `new_relation` proposal, from any source, that already holds `fact`:
   * a waiting one first (its id is named in the answer; the newest when
   * several), then a dismissed one. Null when there is none.
   */
  async findQueuedProposal(
    fact: RelationProposalFact
  ): Promise<QueuedRelationProposal | null> {
    const rows = await this.repository.findNewRelationsBetween(
      [fact.from_id, fact.to_id],
      [...QUEUED_STATUSES, 'dismissed']
    );
    const same = rows.filter((row) => holdsSameFact(row.payload, fact));
    const waiting = same.find((row) =>
      (QUEUED_STATUSES as readonly string[]).includes(row.status)
    );
    if (waiting)
      return { status: 'already_pending', suggestion_id: waiting.id };
    return same.some((row) => row.status === 'dismissed')
      ? { status: 'dismissed' }
      : null;
  }

  /** Queue one proposal; over the session's pending cap, nothing is written. */
  async propose(
    payload: RelationProposalPayload,
    source: RelationProposalSource
  ): Promise<RelationProposalWrite> {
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
        suggestion_id: (await this.repository.create(input)).id,
      };
    }
    const row = await this.repository.createWithinPendingCap(input, {
      sourceContext: source.sourceContext,
      sessionId: source.agent.provenance.session_id,
      limit: AGENT_PENDING_CAP,
    });
    return row
      ? { status: 'created', suggestion_id: row.id }
      : { status: 'pending_cap' };
  }
}
