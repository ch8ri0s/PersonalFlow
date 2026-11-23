// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog entries of the relationships plugin (Story 69.3), split out
 * of `entries.ts`, which re-exports them and lists them in `AGENT_CATALOG`.
 * Static data only.
 */

import * as z from 'zod/v4';
import {
  ADDITIVE,
  defineAgentTool,
  DESTRUCTIVE,
  FULL,
  READ,
} from './defineAgentTool';
import { LINK_RELATION_TYPES } from './vocabularies';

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

export const LINK_CONTACTS = defineAgentTool({
  name: 'link-contacts',
  title: 'Link Contacts',
  description:
    'Create a typed relationship between two PersonalFLOW contacts with optional context.',
  input: z.object({
    from_id: z.string().describe('Source contact entity ID'),
    to_id: z.string().describe('Target contact entity ID'),
    type: z.enum(LINK_RELATION_TYPES).describe('Relationship type'),
    context: z
      .string()
      .optional()
      .describe(
        'Context for the relationship (e.g., "Met at Web Summit 2025")'
      ),
  }),
  class: 'write',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: false,
  requires: ['agentReadService', 'relationshipService'],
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
