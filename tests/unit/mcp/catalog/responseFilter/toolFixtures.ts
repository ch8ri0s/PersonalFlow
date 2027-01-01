// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: one success payload per agent tool, built with the handlers'
 * own mappers (`mapEntityToContact`, `mapEntitySummary`, `textResponse`) in
 * the exact shape each handler under `src/mcp/plugins/*\/tools/` emits.
 * Every record carries an undeclared `foo` and a provenance key, so the
 * tests can show both are dropped.
 */
import type { AgentToolName } from '../../../../../src/mcp/catalog';
import {
  mapEntityToContact,
  mapEntitySummary,
} from '../../../../../src/mcp/utils';

export const IDS = {
  alex: '11111111-1111-4111-8111-111111111111',
  sam: '22222222-2222-4222-8222-222222222222',
  acme: '33333333-3333-4333-8333-333333333333',
  email: '44444444-4444-4444-8444-444444444444',
  phone: '55555555-5555-4555-8555-555555555555',
  note: '66666666-6666-4666-8666-666666666666',
  relation: '77777777-7777-4777-8777-777777777777',
} as const;

export const ALEX_ENTITY = {
  id: IDS.alex,
  type: 'Contact',
  name: 'Alex Rivera',
  created_at: '2026-01-02T00:00:00.000Z',
  properties: {
    first_name: 'Alex',
    last_name: 'Rivera',
    company: 'Acme Corp',
    job_title: 'VP Engineering',
    tags: ['partner'],
    emails: [{ address: 'alex@acme.example' }],
    phones: [{ number: '+41 79 000 00 01' }],
    linkedin_url: 'https://linkedin.example/alex',
  },
};

const SAM_ENTITY = {
  id: IDS.sam,
  type: 'Contact',
  name: 'Sam Okonkwo',
  properties: {
    first_name: 'Sam',
    last_name: 'Okonkwo',
    company: null,
    job_title: null,
    tags: [],
    emails: [{ address: 'sam@else.example' }],
  },
};

const ENTITY_SUMMARIES = [
  mapEntitySummary(ALEX_ENTITY),
  mapEntitySummary({ id: IDS.acme, type: 'Company', name: 'Acme Corp' }),
  mapEntitySummary({ id: IDS.email, type: 'Email', name: 'alex@acme.example' }),
  mapEntitySummary({ id: IDS.phone, type: 'Phone', name: '+41 79 000 00 01' }),
  mapEntitySummary({ id: IDS.note, type: 'Note', name: 'Met at the fair' }),
];

/** Adds an undeclared key and a provenance key to a record. */
function tainted<T extends object>(record: T): T {
  return { ...record, foo: 'undeclared', created_by: 'claude-code' };
}

const contact = (
  entity: unknown,
  opts?: Parameters<typeof mapEntityToContact>[1]
) => tainted(mapEntityToContact(entity, opts));

const gap = (entity_id: string) => ({
  entity_id,
  gap_type: 'missing_email',
  severity: 'medium',
  description: 'No email address for Alex Rivera',
  recommended_action: 'Ask Alex for an email address',
  confidence: 0.9,
  days_since: null,
});

export const TOOL_FIXTURES: {
  readonly [T in AgentToolName]: Record<string, unknown>;
} = {
  'find-contacts': {
    contacts: [contact(ALEX_ENTITY), contact(SAM_ENTITY)],
    total: 2,
  },
  'get-contact': {
    contact: contact(ALEX_ENTITY, {
      phones: true,
      linkedin: true,
      created_at: true,
    }),
    known_personally: true,
    relationships: [
      {
        type: 'knows',
        direction: 'outgoing',
        contact: tainted({
          id: IDS.sam,
          type: 'Contact',
          first_name: 'Sam',
          last_name: 'Okonkwo',
          name: 'Sam Okonkwo',
        }),
        context: 'Met at the conference',
      },
    ],
    notes: 'Prefers calls in the morning',
    stats: { total_relationships: 1, total_notes: 1 },
  },
  'search-graph': {
    results: ENTITY_SUMMARIES.map((summary, index) =>
      tainted({ ...summary, score: 1 - index / 10 })
    ),
    total: ENTITY_SUMMARIES.length,
  },
  'query-entities': {
    entities: ENTITY_SUMMARIES.map(tainted),
    total: ENTITY_SUMMARIES.length,
    truncated: false,
  },
  'get-relations': {
    relations: [
      {
        id: IDS.relation,
        type: 'works_at',
        from: IDS.alex,
        to: IDS.acme,
        properties: {
          title: 'VP',
          created_by: 'cursor',
          source_context: 'mcp-agent',
          observations: ['x'],
        },
        is_current: 1,
        valid_from: '2026-01-01',
        valid_to: null,
        foo: 'undeclared',
      },
    ],
    total: 1,
    truncated: false,
  },
  'find-path': {
    paths: [
      {
        entities: [IDS.alex, IDS.sam],
        hops: [{ type: 'knows', from: IDS.alex, to: IDS.sam, foo: 1 }],
        introductions: 1,
        weight: 2,
      },
    ],
    ask_first: IDS.alex,
    found: true,
    already_known: false,
    no_origins: false,
    target_kind: 'contact',
    known_employee_ids: [],
    no_employees: false,
  },
  'common-connections': {
    connections: [
      tainted(
        mapEntitySummary({ id: IDS.acme, type: 'Company', name: 'Acme Corp' })
      ),
    ],
    total: 1,
    truncated: false,
  },
  'find-duplicates': {
    pairs: [
      {
        contacts: [contact(ALEX_ENTITY), contact(SAM_ENTITY)],
        confidence: 0.8,
        match_reasons: ['name', 'email'],
      },
    ],
    total_pairs: 1,
    truncated: false,
  },
  'crm-summary': {
    total_contacts: 2,
    total_companies: 1,
    total_relationships: 3,
    recent_contacts: [
      tainted({
        id: IDS.alex,
        first_name: 'Alex',
        last_name: 'Rivera',
        created_at: '2026-01-02T00:00:00.000Z',
      }),
    ],
    top_tags: [{ tag: 'partner', count: 1 }],
    orphan_contacts: 0,
    contacts_missing_info: 1,
  },
  'gap-analysis': {
    counts: { missing_email: { total: 1, open: 1 } },
    contacts: [
      {
        entity_id: IDS.alex,
        display_name: 'Alex Rivera',
        last_interaction_at: null,
        gaps: [gap(IDS.alex)],
      },
    ],
    total_contacts: 1,
    page: 1,
    page_size: 50,
    has_more: false,
  },
  'get-network': {
    center: tainted({ id: IDS.alex, first_name: 'Alex', last_name: 'Rivera' }),
    connections: [
      {
        contact: tainted(mapEntitySummary(SAM_ENTITY)),
        relationship: { type: 'knows', context: 'Old friend' },
        degree: 1,
      },
    ],
    total: 1,
  },
  'add-contact': {
    contact: tainted({
      id: IDS.alex,
      first_name: 'Alex',
      last_name: 'Rivera',
      company: 'Acme Corp',
      job_title: 'VP Engineering',
      tags: ['partner'],
      emails: ['alex@acme.example'],
      phones: ['+41 79 000 00 01'],
    }),
    // Story 77.4: add-contact proposes; an existing owner comes back here.
    message: 'This person is already a contact.',
    result: 'refused',
    reason: 'already_contact',
  },
  'update-contact': {
    contact: contact(ALEX_ENTITY, { phones: true }),
    result: 'applied',
  },
  'add-note': {
    success: true,
    contact: tainted({ id: IDS.alex, first_name: 'Alex', last_name: 'Rivera' }),
    result: 'applied',
  },
  'record-interaction': {
    success: true,
    contact: tainted({ id: IDS.alex, first_name: 'Alex', last_name: 'Rivera' }),
    recorded: {
      source: 'agent',
      interaction_type: 'email',
      occurred_at: '2026-11-01T00:00:00.000Z',
      source_ref: 'msg-1',
    },
    latest_interaction: {
      occurred_at: '2026-11-01T00:00:00.000Z',
      interaction_type: 'email',
      source: 'agent',
    },
    result: 'applied',
  },
  // Story 77.1: write tools answer through `writeResults.ts`.
  'propose-contact': {
    legacy_status: 'already_contact',
    contact: contact(ALEX_ENTITY),
    message:
      'This person is already a contact. Use record-interaction to log the exchange instead.',
    email: 'alex@acme.example',
    result: 'refused',
    reason: 'already_contact',
  },
  // Story 77.3: compact items, one per input person, in input order.
  'propose-batch': {
    results: [
      {
        index: 0,
        email: 'sam.o@else.example',
        result: 'proposed',
        suggestion_id: 'sug-1',
        possible_duplicate_of: IDS.sam,
      },
      {
        index: 1,
        email: 'alex@acme.example',
        result: 'refused',
        reason: 'already_contact',
        contact: contact(ALEX_ENTITY),
      },
      {
        index: 2,
        email: 'kim@else.example',
        result: 'refused',
        reason: 'invalid',
        error:
          'The suggestion could not be created — nothing was written. Report this rather than treating the person as a bulk sender.',
      },
    ],
    counts: {
      proposed: 1,
      refused_by_reason: { already_contact: 1, invalid: 1 },
      errors: 1,
    },
    message:
      '1 queued for review in PersonalFLOW → Suggestions; the user decides whether each becomes a contact.',
  },
  // Story 95.7: a proposal, never a created relation.
  'link-contacts': {
    proposal: {
      type: 'knows',
      from: tainted({ id: IDS.alex, name: 'Alex Rivera' }),
      to: tainted({ id: IDS.sam, name: 'Sam Okonkwo' }),
      context: 'Introduced by Kim',
    },
    result: 'proposed',
    suggestion_id: 'sug-link-1',
    message: 'Queued for review in PersonalFLOW → Suggestions.',
  },
  'remove-relation': {
    removed: true,
    mode: 'ended',
    relation_id: IDS.relation,
    ended_on: '2026-11-23',
    note: 'Relationship marked as ended — history preserved for point-in-time queries.',
    result: 'applied',
  },
};
