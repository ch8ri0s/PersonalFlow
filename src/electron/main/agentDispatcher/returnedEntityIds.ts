// SPDX-License-Identifier: EUPL-1.2
/**
 * `entity_ids_returned` of an agent call record (Story 71.2, AD-25): which
 * entities a read tool's payload showed the agent. One extractor per tool,
 * keyed by `AgentToolName`, so a new tool without one fails to compile. Each
 * extractor knows where its tool puts ids (`id`, `contact_id`, `from`/`to`,
 * a nested `contact`, …): a generic "every string" walk would store caller
 * text echoed back in the payload.
 *
 * Write tools that do not propose yet return `[]`. Only uuid-shaped values are
 * kept (entity ids are uuid v4), deduplicated, capped at
 * {@link MAX_RETURNED_ENTITY_IDS}.
 */
import type { AgentToolName } from '../../../mcp/catalog';
import type { AgentToolResult } from '../../../mcp/catalog/handlerTypes';

export const MAX_RETURNED_ENTITY_IDS = 500;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lists the candidate ids in one tool's parsed payload. */
export type EntityIdExtractor = (payload: unknown) => unknown[];

type Json = Record<string, unknown>;

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)[key]
    : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** `payload[arrayKey][*][idKey]`. */
function idsIn(payload: unknown, arrayKey: string, idKey = 'id'): unknown[] {
  return list(field(payload, arrayKey)).map((item) => field(item, idKey));
}

const none: EntityIdExtractor = () => [];

export const RETURNED_ENTITY_ID_EXTRACTORS: {
  readonly [TName in AgentToolName]: EntityIdExtractor;
} = {
  'find-contacts': (p) => idsIn(p, 'contacts'),
  'get-contact': (p) => [
    field(field(p, 'contact'), 'id'),
    ...list(field(p, 'relationships')).map((r) =>
      field(field(r, 'contact'), 'id')
    ),
  ],
  'search-graph': (p) => idsIn(p, 'results'),
  'query-entities': (p) => idsIn(p, 'entities'),
  'get-relations': (p) => [
    ...idsIn(p, 'relations', 'from'),
    ...idsIn(p, 'relations', 'to'),
  ],
  'find-path': (p) => [
    field(p, 'ask_first'),
    ...list(field(p, 'known_employee_ids')),
    ...list(field(p, 'paths')).flatMap((path) => [
      ...list(field(path, 'entities')),
      ...list(field(path, 'hops')).flatMap((hop) => [
        field(hop, 'from'),
        field(hop, 'to'),
      ]),
    ]),
  ],
  'common-connections': (p) => idsIn(p, 'connections'),
  'find-duplicates': (p) =>
    list(field(p, 'pairs')).flatMap((pair) =>
      list(field(pair, 'contacts')).map((c) => field(c, 'id'))
    ),
  'crm-summary': (p) => idsIn(p, 'recent_contacts'),
  'gap-analysis': (p) => [
    field(p, 'contact_id'),
    ...idsIn(p, 'gaps', 'entity_id'),
    ...idsIn(p, 'contacts', 'entity_id'),
  ],
  'get-network': (p) => [
    field(field(p, 'center'), 'id'),
    ...list(field(p, 'connections')).map((c) =>
      field(field(c, 'contact'), 'id')
    ),
  ],
  // Story 77.4: `already_contact` returns the existing contact, a flagged
  // proposal the contact it may duplicate.
  'add-contact': (p) => [
    field(field(p, 'contact'), 'id'),
    field(p, 'possible_duplicate_of'),
  ],
  // Write tools: their returned ids are recorded once they propose.
  'update-contact': none,
  'add-note': none,
  'record-interaction': none,
  // Story 77.2: a flagged proposal returns the existing contact's id;
  // `already_contact` returns that contact (Story 77.3: as the batch does).
  'propose-contact': (p) => [
    field(field(p, 'contact'), 'id'),
    field(p, 'possible_duplicate_of'),
  ],
  // Story 77.3: every item's existing contact and duplicate flag.
  'propose-batch': (p) =>
    list(field(p, 'results')).flatMap((item) => [
      field(field(item, 'contact'), 'id'),
      field(item, 'possible_duplicate_of'),
    ]),
  // Story 95.7: the two contacts of the proposal, or of the relation
  // already recorded.
  'link-contacts': (p) =>
    ['proposal', 'existing'].flatMap((key) => [
      field(field(field(p, key), 'from'), 'id'),
      field(field(field(p, key), 'to'), 'id'),
    ]),
  'remove-relation': none,
};

function parsePayload(result: AgentToolResult): unknown {
  if (result.isError === true) return null;
  const first = result.content[0] as
    { type?: unknown; text?: unknown } | undefined;
  if (first?.type !== 'text' || typeof first.text !== 'string') return null;
  try {
    return JSON.parse(first.text) as unknown;
  } catch {
    return null;
  }
}

/** The uuid-shaped entity ids `tool`'s result showed, deduped and capped. */
export function extractReturnedEntityIds(
  tool: AgentToolName,
  result: AgentToolResult
): string[] {
  const payload = parsePayload(result);
  if (payload === null) return [];
  const candidates = RETURNED_ENTITY_ID_EXTRACTORS[tool](payload);
  const ids = new Set<string>();
  for (const candidate of candidates) {
    if (ids.size >= MAX_RETURNED_ENTITY_IDS) break;
    if (typeof candidate === 'string' && UUID_PATTERN.test(candidate)) {
      ids.add(candidate);
    }
  }
  return [...ids];
}
