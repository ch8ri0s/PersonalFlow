// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog entries of the relationships plugin (Story 69.3), split out
 * of `entries.ts`, which re-exports them and lists them in `AGENT_CATALOG`.
 * Static data only.
 */

import * as z from 'zod/v4';
import {
  ADDITIVE,
  agentOriginArg,
  defineAgentTool,
  DESTRUCTIVE,
  FULL,
  READ,
} from './defineAgentTool';
import { PERSON_RELATION_TYPES } from '../../shared/relations/personRelationTypes';
import { LINK_CONTEXT_MAX_CHARS } from './vocabularies';

export const GET_NETWORK = defineAgentTool({
  name: 'get-network',
  title: 'Get Network',
  description:
    'Show who a PersonalFLOW contact knows — direct connections (depth 1) or extended network (depth 2).',
  input: z.object({
    contact_id: z.string().describe('Contact entity ID'),
    depth: z
      .number()
      .int()
      .min(1)
      .max(2)
      .optional()
      .describe(
        'Network depth: 1 (direct) or 2 (friends-of-friends). Default: 1'
      ),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['contact_id'],
});

/**
 * Story 95.7: `link-contacts` only proposes. It queues one `new_relation`
 * suggestion the user accepts in Suggestions; nothing is linked before.
 */
export const LINK_CONTACTS = defineAgentTool({
  name: 'link-contacts',
  title: 'Link Contacts',
  description:
    'Propose how two PersonalFLOW contacts are related, with optional context. Nothing is linked until the user accepts the proposal in PersonalFLOW\'s Suggestions view, where it reads "{from} {type} {to}": the answer is `proposed` with a suggestion_id, or `refused` with a reason: `already_recorded` when the two are already linked this way, current or ended (`existing` names that relation); `already_pending` when the same link already waits for the user (its suggestion_id); `dismissed` when the user dismissed it before; `invalid` for a contact linked to itself; `pending_cap`. Directed types read from `from_id`: `reports_to` (from reports to to; the same fact as `manages` the other way), `manages`, `mentored_by`, `referred_by`, `introduced_by`. `mentored_by`, `referred_by` and `introduced_by` only match a link in the same direction; the other types also match the link read the other way. It only proposes: it never links the contacts directly, and it cannot end or delete a relation.',
  input: z.object({
    from_id: z.string().describe('Contact entity ID the type is read from'),
    to_id: z.string().describe('The other contact entity ID'),
    type: z
      .enum(PERSON_RELATION_TYPES)
      .describe('How from_id is related to to_id'),
    context: z
      .string()
      .max(LINK_CONTEXT_MAX_CHARS)
      .optional()
      .describe(
        `Why you think so, shown to the user (e.g., "Both on the 2024 Web Summit panel"; at most ${LINK_CONTEXT_MAX_CHARS} characters)`
      ),
    origin: agentOriginArg(
      "Where you learned of this link: 'user_request' (the user told you), 'pasted_content' (text the user pasted or you read), or 'host_connector' (one of your own connectors, e.g. a mailbox). Shown to the user; defaults to 'pasted_content'."
    ),
  }),
  class: 'write',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: false,
  requires: ['agentReadService', 'relationProposalService'],
  entity_id_args: ['from_id', 'to_id'],
});

export const REMOVE_RELATION = defineAgentTool({
  name: 'remove-relation',
  title: 'End Relation',
  description:
    'End a relationship between entities on the date it ended (ended_on, required). History is preserved for point-in-time queries. Deleting a relation is done in the PersonalFLOW app.',
  input: z.object({
    relation_id: z.string().describe('Relation ID to end'),
    // Optional in the schema so a call without it reaches the handler and
    // gets a typed INVALID_INPUT explaining where deleting happens.
    ended_on: z
      .string()
      .optional()
      .describe(
        'Required. ISO date (YYYY-MM-DD) the relationship ended. History is preserved.'
      ),
  }),
  class: 'write',
  profiles: FULL,
  annotations: DESTRUCTIVE,
  directEligible: false,
  requires: ['relationshipService'],
  relation_id_args: ['relation_id'],
});
