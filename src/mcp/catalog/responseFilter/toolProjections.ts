// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: what each tool's success payload may carry across the agent
 * surface, keyed by `AgentToolName` so a new tool fails to compile until it
 * is declared (the same pattern as `RETURNED_ENTITY_ID_EXTRACTORS`). Each
 * entry mirrors its handler under `src/mcp/plugins/*\/tools/`; a key it does
 * not list is dropped by the response filter.
 */
import type { AgentToolName } from '../entries';
import {
  arr,
  freeText,
  obj,
  personName,
  record,
  ref,
  value,
  type ObjectShape,
} from './shapes';

/** A contact mapped by `mapEntityToContact` (no `type` key). */
const contact = record({ defaultType: 'Contact' });
/** Any entity: `mapEntitySummary`, or an inline `{ id, name, … }` ref. */
const entity = record();

const v = value();

/**
 * Story 77.1: the `writeResults.ts` item fields every write tool answers
 * with (`suggestion_id` is declared per tool where it can appear).
 */
const WRITE_RESULT = { result: v, reason: v } as const;

const gapSignal = obj({
  entity_id: ref('Contact'),
  gap_type: v,
  severity: v,
  description: freeText(),
  recommended_action: freeText(),
  confidence: v,
  days_since: v,
  disposition: v,
});

export const TOOL_PROJECTIONS: {
  readonly [TName in AgentToolName]: ObjectShape;
} = {
  'find-contacts': obj({ contacts: arr(contact), total: v }),
  'get-contact': obj({
    contact,
    known_personally: v,
    relationships: arr(
      obj({
        type: v,
        direction: v,
        contact: entity,
        context: freeText(),
      })
    ),
    notes: freeText('notes'),
    stats: obj({ total_relationships: v, total_notes: v }),
  }),
  'search-graph': obj({
    results: arr(record({ extra: { score: v } })),
    total: v,
  }),
  'query-entities': obj({ entities: arr(entity), total: v, truncated: v }),
  'get-relations': obj({
    relations: arr(
      obj({
        id: v,
        type: v,
        from: ref(),
        to: ref(),
        properties: freeText(),
        is_current: v,
        valid_from: v,
        valid_to: v,
      })
    ),
    total: v,
    truncated: v,
  }),
  'find-path': obj({
    paths: arr(
      obj({
        entities: arr(ref()),
        hops: arr(obj({ type: v, from: ref(), to: ref() })),
        introductions: v,
      })
    ),
    ask_first: ref('Contact'),
    found: v,
    already_known: v,
    no_origins: v,
    target_kind: v,
    known_employee_ids: arr(ref('Contact')),
    no_employees: v,
  }),
  'common-connections': obj({
    connections: arr(entity),
    total: v,
    truncated: v,
  }),
  'find-duplicates': obj({
    pairs: arr(
      obj({ contacts: arr(contact), confidence: v, match_reasons: v })
    ),
    total_pairs: v,
    truncated: v,
  }),
  'crm-summary': obj({
    total_contacts: v,
    total_companies: v,
    total_relationships: v,
    recent_contacts: arr(contact),
    top_tags: v,
    orphan_contacts: v,
    contacts_missing_info: v,
  }),
  'gap-analysis': obj({
    gap_type: v,
    contact_id: ref('Contact'),
    gaps: arr(gapSignal),
    counts: v,
    contacts: arr(
      obj({
        entity_id: ref('Contact'),
        display_name: personName(),
        last_interaction_at: v,
        gaps: arr(gapSignal),
      })
    ),
    total_contacts: v,
    page: v,
    page_size: v,
    has_more: v,
  }),
  'get-network': obj({
    center: contact,
    connections: arr(
      obj({
        contact: entity,
        relationship: obj({ type: v, context: freeText() }),
        degree: v,
      })
    ),
    total: v,
  }),
  // Story 77.4: a proposal (`suggestion_id`, maybe flagged) or a refusal
  // (`already_contact` carries the existing contact).
  'add-contact': obj({
    ...WRITE_RESULT,
    suggestion_id: v,
    contact,
    possible_duplicate_of: ref('Contact'),
    message: v,
  }),
  'update-contact': obj({ ...WRITE_RESULT, contact }),
  'add-note': obj({ ...WRITE_RESULT, success: v, contact }),
  'record-interaction': obj({
    ...WRITE_RESULT,
    success: v,
    contact,
    recorded: obj({
      source: v,
      interaction_type: v,
      occurred_at: v,
      source_ref: freeText(),
    }),
    latest_interaction: v,
  }),
  'propose-contact': obj({
    ...WRITE_RESULT,
    legacy_status: v,
    email: value({ redact: 'email' }),
    suggestion_id: v,
    message: v,
    contact,
    // Story 77.2: the existing contact a proposal may duplicate (an id only).
    possible_duplicate_of: ref('Contact'),
  }),
  // Story 77.3: one compact item per input person, in input order.
  'propose-batch': obj({
    results: arr(
      obj({
        index: v,
        ...WRITE_RESULT,
        email: value({ redact: 'email' }),
        suggestion_id: v,
        contact,
        possible_duplicate_of: ref('Contact'),
        // A failure text could quote an address: free text, redacted so.
        error: freeText(),
      })
    ),
    counts: obj({ proposed: v, refused_by_reason: v, errors: v }),
    result: v,
    reason: v,
    message: v,
  }),
  // Story 95.7: a proposal (or the relation already recorded), never a
  // created relation.
  'link-contacts': obj({
    ...WRITE_RESULT,
    suggestion_id: v,
    proposal: obj({
      type: v,
      from: contact,
      to: contact,
      context: freeText(),
    }),
    existing: obj({ type: v, from: contact, to: contact, ended: v }),
    message: v,
  }),
  'remove-relation': obj({
    ...WRITE_RESULT,
    removed: v,
    mode: v,
    relation_id: v,
    ended_on: v,
    note: v,
  }),
};
