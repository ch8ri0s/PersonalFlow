// SPDX-License-Identifier: EUPL-1.2
/**
 * Knowledge-graph query and traversal tools — descriptors only. Handlers live
 * in `src/mcp/plugins/graph/tools/*`.
 */

import * as z from 'zod/v4';
import { defineEntry } from '../types';

export const SEARCH_GRAPH_MAX_RESULTS = 25;
export const QUERY_ENTITIES_MAX_RESULTS = 50;
export const FIND_PATH_MAX_DEPTH = 4;

export const searchGraphEntry = defineEntry({
  name: 'search-graph',
  title: 'Search Graph',
  description:
    'Hybrid full-text + semantic search across the PersonalFLOW knowledge graph (contacts, companies, notes, …). Returns ranked entity summaries with scores.',
  inputSchema: {
    query: z
      .string()
      .describe('Natural-language or keyword query across the knowledge graph'),
    entity_types: z
      .array(z.string())
      .optional()
      .describe('Restrict to entity types (e.g. ["Contact", "Company"])'),
    limit: z
      .number()
      .optional()
      .describe(`Max results (default 10, max ${SEARCH_GRAPH_MAX_RESULTS})`),
  },
  class: 'read',
  profiles: ['full', 'slim'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const queryEntitiesEntry = defineEntry({
  name: 'query-entities',
  title: 'Query Entities',
  description:
    'Query PersonalFLOW knowledge-graph entities by type with optional name/company filters. Returns compact entity summaries.',
  inputSchema: {
    type: z
      .string()
      .optional()
      .describe('Entity type filter (e.g. Contact, Company, Tag, Note)'),
    name: z
      .string()
      .optional()
      .describe('Case-insensitive substring match on entity name'),
    company: z
      .string()
      .optional()
      .describe('Case-insensitive substring match on company (contacts)'),
    limit: z
      .number()
      .optional()
      .describe(`Max results (default 20, max ${QUERY_ENTITIES_MAX_RESULTS})`),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const getRelationsEntry = defineEntry({
  name: 'get-relations',
  title: 'Get Relations',
  description:
    'List the relationships of a PersonalFLOW entity (contact, company, …), optionally filtered by direction.',
  inputSchema: {
    entity_id: z.string().describe('Entity ID whose relations to list'),
    direction: z
      .enum(['incoming', 'outgoing', 'both'])
      .optional()
      .describe('Relation direction relative to the entity (default: both)'),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const findPathEntry = defineEntry({
  name: 'find-path',
  title: 'Find Path',
  description:
    'Find how two PersonalFLOW entities are connected — returns relationship paths between them (e.g. contact → company → contact).',
  inputSchema: {
    from_id: z.string().describe('Start entity ID'),
    to_id: z.string().describe('Target entity ID'),
    max_depth: z
      .number()
      .optional()
      .describe(`Maximum path length (default 3, max ${FIND_PATH_MAX_DEPTH})`),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const commonConnectionsEntry = defineEntry({
  name: 'common-connections',
  title: 'Common Connections',
  description:
    'Find entities connected to BOTH given PersonalFLOW entities — shared contacts, companies, or tags.',
  inputSchema: {
    entity_id_a: z.string().describe('First entity ID'),
    entity_id_b: z.string().describe('Second entity ID'),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

/** Graph tools, in catalog order. */
export const GRAPH_ENTRIES = [
  searchGraphEntry,
  queryEntitiesEntry,
  getRelationsEntry,
  findPathEntry,
  commonConnectionsEntry,
] as const;
