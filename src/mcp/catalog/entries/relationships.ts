// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship tools — descriptors only. Handlers live in
 * `src/mcp/plugins/relationships/tools/*`.
 */

import * as z from 'zod/v4';
import { defineEntry } from '../types';

export const RELATION_TYPES = [
  'knows',
  'colleague_of',
  'classmate_of',
  'neighbor_of',
  'family_of',
  'referred_by',
  'met_at',
  'works_at',
  'formerly_at',
  'mentored_by',
  'reports_to',
  'introduced_by',
] as const;

export const getNetworkEntry = defineEntry({
  name: 'get-network',
  title: 'Get Network',
  description:
    'Show who a PersonalFLOW contact knows — direct connections (depth 1) or extended network (depth 2).',
  inputSchema: {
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
  },
  class: 'read',
  profiles: ['full', 'slim'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const linkContactsEntry = defineEntry({
  name: 'link-contacts',
  title: 'Link Contacts',
  description:
    'Create a typed relationship between two PersonalFLOW contacts with optional context.',
  inputSchema: {
    from_id: z.string().describe('Source contact entity ID'),
    to_id: z.string().describe('Target contact entity ID'),
    type: z.enum(RELATION_TYPES).describe('Relationship type'),
    context: z
      .string()
      .optional()
      .describe(
        'Context for the relationship (e.g., "Met at Web Summit 2025")'
      ),
  },
  class: 'write',
  profiles: ['full'],
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
});

/**
 * AD-23's `end-relation`, under its shipped name. End-only: `ended_on` is
 * required, checked by the handler so a missing date gets a typed
 * `INVALID_INPUT` rather than a generic schema error. Deleting a relation is
 * done in the app.
 */
export const removeRelationEntry = defineEntry({
  name: 'remove-relation',
  title: 'Remove Relation',
  description:
    'End a relationship between entities on the date it ended (ended_on, required). History is preserved for point-in-time queries. Deleting a relation is done in the app, not here.',
  inputSchema: {
    relation_id: z.string().describe('Relation ID to end'),
    ended_on: z
      .string()
      .optional()
      .describe(
        'Required. ISO date (YYYY-MM-DD) the relationship ended. A call without it is refused with INVALID_INPUT.'
      ),
  },
  class: 'write',
  profiles: ['full'],
  // Closes a current relation: it drops out of "current" views.
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: false,
  },
});

/** Relationship tools, in catalog order. */
export const RELATIONSHIP_ENTRIES = [
  getNetworkEntry,
  linkContactsEntry,
  removeRelationEntry,
] as const;
