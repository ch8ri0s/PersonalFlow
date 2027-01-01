// SPDX-License-Identifier: EUPL-1.2
/**
 * `entity_ids_returned` extractors (Story 71.2): one per tool, each reading
 * the ids its tool's payload carries (shapes mirror the tool files under
 * `src/mcp/plugins/*\/tools/`), uuid-shaped only, deduped and capped.
 */
import { describe, it, expect } from 'vitest';
import {
  MAX_RETURNED_ENTITY_IDS,
  RETURNED_ENTITY_ID_EXTRACTORS,
  extractReturnedEntityIds,
} from '../../../../../src/electron/main/agentDispatcher/returnedEntityIds';
import { isLedgerServed } from '../../../../../src/electron/main/agentDispatcher/ledgerCatalog';
import {
  AGENT_CATALOG,
  type AgentToolName,
} from '../../../../../src/mcp/catalog';

const A = '0b5c7e0a-1f2d-4c3b-9a8e-7d6c5b4a3f21';
const B = '1c6d8f1b-2e3f-4d4c-8b9f-8e7d6c5b4a32';
const C = '2d7e9a2c-3f4a-4e5d-9caf-9f8e7d6c5b43';
const REL = '3e8fab3d-4a5b-4f6e-8dba-af9e8d7c6b54';

function result(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
  };
}

const contact = (id: string) => ({
  id,
  first_name: 'Ann',
  last_name: 'Lee',
  company: 'Acme',
  emails: ['ann@example.com'],
});

/** One realistic payload per served read tool, and the ids it shows. */
const READ_PAYLOADS: Record<string, [unknown, string[]]> = {
  'find-contacts': [{ contacts: [contact(A), contact(B)], total: 2 }, [A, B]],
  'get-contact': [
    {
      contact: contact(A),
      relationships: [
        {
          type: 'knows',
          direction: 'outgoing',
          contact: { id: B, first_name: 'Bo', last_name: '', name: null },
          context: null,
        },
      ],
      notes: 'met at a conference',
      stats: { total_relationships: 1, total_notes: 1 },
    },
    [A, B],
  ],
  'search-graph': [
    {
      results: [
        { type: 'Contact', ...contact(A), score: 0.9 },
        { id: C, type: 'Company', name: 'Acme', score: 0.5 },
      ],
      total: 2,
    },
    [A, C],
  ],
  'query-entities': [
    {
      entities: [{ id: C, type: 'Company', name: 'Acme' }],
      total: 1,
      truncated: false,
    },
    [C],
  ],
  'get-relations': [
    {
      relations: [
        {
          id: REL,
          type: 'works_at',
          from: A,
          to: C,
          properties: {},
          is_current: true,
          valid_from: null,
          valid_to: null,
        },
      ],
      total: 1,
      truncated: false,
    },
    [A, C],
  ],
  'find-path': [
    {
      paths: [
        {
          entities: [A, C, B],
          hops: [
            { type: 'works_at', from: A, to: C },
            { type: 'works_at', from: B, to: C },
          ],
          introductions: 1,
        },
      ],
      ask_first: A,
      found: true,
      already_known: false,
      no_origins: false,
      target_kind: 'company',
      known_employee_ids: [REL],
      no_employees: false,
    },
    [A, REL, C, B],
  ],
  'common-connections': [
    { connections: [{ type: 'Contact', ...contact(B) }], total: 1 },
    [B],
  ],
  'find-duplicates': [
    {
      pairs: [
        {
          contacts: [contact(A), { id: B }],
          confidence: 0.9,
          match_reasons: ['email'],
        },
      ],
      total_pairs: 1,
      truncated: false,
    },
    [A, B],
  ],
  'crm-summary': [
    {
      total_contacts: 3,
      total_companies: 1,
      total_relationships: 2,
      recent_contacts: [
        { id: A, first_name: 'Ann', last_name: '', created_at: null },
      ],
      top_tags: [{ tag: 'vip', count: 1 }],
      orphan_contacts: 1,
      contacts_missing_info: 0,
    },
    [A],
  ],
  'gap-analysis': [
    {
      counts: { stale: 1 },
      contacts: [
        {
          entity_id: B,
          display_name: 'Bo',
          last_interaction_at: null,
          gaps: [{ type: 'stale' }],
        },
      ],
      total_contacts: 1,
      page: 1,
      page_size: 20,
      has_more: false,
    },
    [B],
  ],
  'get-network': [
    {
      center: { id: A, first_name: 'Ann', last_name: 'Lee' },
      connections: [
        {
          contact: { type: 'Contact', ...contact(B) },
          relationship: { type: 'knows', context: null },
          degree: 1,
        },
        { contact: { id: C }, relationship: { type: 'x' }, degree: 2 },
      ],
      total: 2,
    },
    [A, B, C],
  ],
  // Story 77.1: a proposal shows no entity, only its suggestion id.
  'propose-contact': [
    {
      result: 'proposed',
      suggestion_id: A,
      legacy_status: 'proposed',
      email: 'ada@example.com',
    },
    [],
  ],
  // Story 77.4: a flagged proposal names the contact it may duplicate.
  'add-contact': [
    { result: 'proposed', suggestion_id: A, possible_duplicate_of: B },
    [B],
  ],
  // Story 95.7: the proposal's two contacts.
  'link-contacts': [
    {
      result: 'proposed',
      suggestion_id: REL,
      proposal: { type: 'knows', from: contact(A), to: contact(B) },
    },
    [A, B],
  ],
  // Story 77.3: every item's existing contact and duplicate flag.
  'propose-batch': [
    {
      results: [
        {
          index: 0,
          result: 'proposed',
          suggestion_id: REL,
          possible_duplicate_of: A,
        },
        {
          index: 1,
          result: 'refused',
          reason: 'already_contact',
          contact: contact(B),
        },
        { index: 2, result: 'refused', reason: 'dismissed' },
        { index: 3, result: 'proposed', suggestion_id: C },
      ],
      counts: { proposed: 2, refused_by_reason: {} },
      message: 'm',
    },
    [A, B],
  ],
};

describe('returned entity ids', () => {
  it('has one extractor per catalog tool', () => {
    expect(Object.keys(RETURNED_ENTITY_ID_EXTRACTORS).sort()).toEqual(
      AGENT_CATALOG.map((e) => e.name).sort()
    );
  });

  const served = AGENT_CATALOG.filter(isLedgerServed).map((e) => e.name);

  it('covers every served tool here', () => {
    expect(Object.keys(READ_PAYLOADS).sort()).toEqual([...served].sort());
  });

  it.each(Object.entries(READ_PAYLOADS))(
    '%s lists the entities its payload shows',
    (name, [payload, ids]) => {
      expect(
        extractReturnedEntityIds(name as AgentToolName, result(payload))
      ).toEqual(ids);
    }
  );

  it('reads the single-contact gap-analysis shape', () => {
    expect(
      extractReturnedEntityIds(
        'gap-analysis',
        result({ contact_id: A, gaps: [{ entity_id: A, type: 'stale' }] })
      )
    ).toEqual([A]);
  });

  it.each(
    AGENT_CATALOG.filter(
      (e) =>
        e.class !== 'read' &&
        e.name !== 'propose-contact' &&
        e.name !== 'add-contact' &&
        e.name !== 'link-contacts'
    ).map((e) => e.name)
  )('%s returns [] until it proposes', (name) => {
    expect(
      extractReturnedEntityIds(name, result({ id: A, contact: contact(B) }))
    ).toEqual([]);
  });

  it("propose-contact records an already_contact answer's contact id (Story 77.3)", () => {
    expect(
      extractReturnedEntityIds(
        'propose-contact',
        result({
          result: 'refused',
          reason: 'already_contact',
          contact: contact(B),
        })
      )
    ).toEqual([B]);
    expect(
      extractReturnedEntityIds(
        'propose-contact',
        result({ result: 'proposed', possible_duplicate_of: A })
      )
    ).toEqual([A]);
  });

  it("add-contact records an already_contact answer's contact id (Story 77.4)", () => {
    expect(
      extractReturnedEntityIds(
        'add-contact',
        result({
          result: 'refused',
          reason: 'already_contact',
          contact: contact(B),
        })
      )
    ).toEqual([B]);
  });

  it('link-contacts records the two contacts of a proposal or of the relation already recorded (Story 95.7)', () => {
    expect(
      extractReturnedEntityIds(
        'link-contacts',
        result({
          result: 'proposed',
          suggestion_id: 'sug-1',
          proposal: { type: 'knows', from: contact(A), to: contact(B) },
        })
      )
    ).toEqual([A, B]);
    expect(
      extractReturnedEntityIds(
        'link-contacts',
        result({
          result: 'refused',
          reason: 'already_recorded',
          existing: { type: 'manages', from: contact(C), to: contact(A) },
        })
      )
    ).toEqual([C, A]);
    expect(
      extractReturnedEntityIds(
        'link-contacts',
        result({ result: 'refused', reason: 'invalid' })
      )
    ).toEqual([]);
  });

  it('keeps only uuid-shaped values, never echoed caller text', () => {
    expect(
      extractReturnedEntityIds(
        'find-contacts',
        result({
          contacts: [
            { id: 'Ann Lee' },
            { id: 42 },
            { id: null },
            { id: `${A}x` },
            { id: A },
          ],
        })
      )
    ).toEqual([A]);
  });

  it('dedupes and caps at the limit', () => {
    const many = Array.from({ length: MAX_RETURNED_ENTITY_IDS + 20 }, (_, i) =>
      contact(`00000000-0000-4000-8000-${i.toString(16).padStart(12, '0')}`)
    );
    const ids = extractReturnedEntityIds(
      'find-contacts',
      result({ contacts: [contact(A), contact(A), ...many] })
    );
    expect(ids).toHaveLength(MAX_RETURNED_ENTITY_IDS);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe(A);
  });

  it('returns [] for an error, a non-JSON or an odd-shaped payload', () => {
    expect(
      extractReturnedEntityIds('find-contacts', {
        content: [
          { type: 'text', text: JSON.stringify({ contacts: [contact(A)] }) },
        ],
        isError: true,
      })
    ).toEqual([]);
    expect(
      extractReturnedEntityIds('find-contacts', {
        content: [{ type: 'text', text: 'not json' }],
      })
    ).toEqual([]);
    expect(extractReturnedEntityIds('find-contacts', { content: [] })).toEqual(
      []
    );
    expect(extractReturnedEntityIds('find-contacts', result(null))).toEqual([]);
    expect(
      extractReturnedEntityIds('find-contacts', result({ contacts: 'x' }))
    ).toEqual([]);
    expect(extractReturnedEntityIds('find-path', result([A]))).toEqual([]);
  });
});
