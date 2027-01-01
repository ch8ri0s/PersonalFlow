// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the agent response filter over every tool's real payload
 * shape (`toolFixtures.ts`): field redaction per kind, Summaries Only,
 * undeclared keys, provenance stripping, the envelope and the marker.
 */
import { describe, it, expect } from 'vitest';
import {
  AGENT_CATALOG,
  type AgentToolName,
} from '../../../../../src/mcp/catalog';
import {
  applyResponseFilter,
  type ResponseFilterSettings,
} from '../../../../../src/mcp/catalog/responseFilter';
import { PROVENANCE_KEYS } from '../../../../../src/mcp/catalog/responseFilter/provenance';
import {
  errorResponse,
  recordNotFoundResponse,
  textResponse,
} from '../../../../../src/mcp/utils';
import { HANDLER_FAILED_MESSAGE } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { DEFAULT_REDACTED_FIELDS } from '../../../../../src/shared/agentSurface/agentHostGrant';
import { IDS, TOOL_FIXTURES } from './toolFixtures';

const DEFAULTS: ResponseFilterSettings = {
  redacted_fields: DEFAULT_REDACTED_FIELDS,
  summaries_only: false,
};
const NOTHING: ResponseFilterSettings = {
  redacted_fields: [],
  summaries_only: false,
};
const SUMMARIES: ResponseFilterSettings = {
  redacted_fields: [],
  summaries_only: true,
};

type Json = Record<string, any>;

function run(
  tool: AgentToolName,
  settings: ResponseFilterSettings,
  payload: unknown = TOOL_FIXTURES[tool]
) {
  const result = applyResponseFilter(
    { name: tool },
    textResponse(payload),
    settings
  );
  return { result, body: JSON.parse(result.content[0].text) as Json };
}

/** Every key at any depth. */
function allKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => allKeys(item, keys));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      allKeys(child, keys);
    }
  }
  return keys;
}

/** Every string at any depth. */
function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => allStrings(item, out));
  else if (value && typeof value === 'object')
    Object.values(value).forEach((child) => allStrings(child, out));
  return out;
}

const TOOLS = AGENT_CATALOG.map((entry) => entry.name);
const ENVELOPE_KEYS = [
  'via',
  'entity_refs',
  'omitted_fields',
  'summaries_only',
];

describe('applyResponseFilter: every tool', () => {
  it.each(TOOLS)(
    '%s: undeclared keys and provenance are dropped, the envelope and marker added',
    (tool) => {
      const { result, body } = run(tool, NOTHING);
      expect(result._meta).toEqual({ via: 'PersonalFLOW' });
      expect(result.isError).toBeUndefined();
      const keys = allKeys(body);
      expect(keys.has('foo')).toBe(false);
      for (const key of PROVENANCE_KEYS) expect(keys.has(key)).toBe(false);
      expect(Object.keys(body).slice(-4)).toEqual(ENVELOPE_KEYS);
      expect(body.via).toBe('PersonalFLOW');
      expect(body.omitted_fields).toEqual([]);
      expect(body.summaries_only).toBe(false);
      // Today's top-level keys are all kept with nothing redacted.
      expect(Object.keys(body).slice(0, -4)).toEqual(
        Object.keys(TOOL_FIXTURES[tool])
      );
    }
  );

  it.each(TOOLS)(
    '%s: under the defaults no email, phone or note value crosses',
    (tool) => {
      const { body } = run(tool, DEFAULTS);
      const keys = allKeys(body);
      for (const key of [
        'emails',
        'email',
        'phones',
        'phone',
        'notes',
        'observations',
      ]) {
        expect(keys.has(key)).toBe(false);
      }
      const strings = allStrings(body);
      expect(strings).not.toContain('alex@acme.example');
      expect(strings).not.toContain('+41 79 000 00 01');
      expect(strings).not.toContain('Met at the fair');
      expect(strings).not.toContain('Prefers calls in the morning');
      expect(body.omitted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
    }
  );

  it.each(TOOLS)(
    '%s: entity_refs declares every returned entity id',
    (tool) => {
      const { body } = run(tool, NOTHING);
      const uuids = new Set(
        allStrings({ ...body, entity_refs: undefined }).filter((s) =>
          Object.values(IDS).includes(s as never)
        )
      );
      uuids.delete(IDS.relation); // a relation id is not an entity ref
      expect(new Set(body.entity_refs.map((ref: Json) => ref.id))).toEqual(
        uuids
      );
    }
  );

  it.each(TOOLS)(
    '%s: Summaries Only reduces every entity record to id, type, name, company, summary',
    (tool) => {
      const { body } = run(tool, SUMMARIES);
      const keys = allKeys(body);
      for (const key of [
        'first_name',
        'last_name',
        'job_title',
        'tags',
        'emails',
        'phones',
        'linkedin_url',
        'created_at',
        'context',
        'properties',
        'description',
        'recommended_action',
        'notes',
        'score',
      ]) {
        expect(keys.has(key)).toBe(false);
      }
      expect(body.summaries_only).toBe(true);
    }
  );
});

describe('applyResponseFilter: per-tool rules', () => {
  it('find-contacts, defaults: contacts without emails; counts unchanged', () => {
    const { body } = run('find-contacts', DEFAULTS);
    expect(body.total).toBe(2);
    expect(body.contacts).toHaveLength(2);
    expect(body.contacts[0]).toEqual({
      id: IDS.alex,
      first_name: 'Alex',
      last_name: 'Rivera',
      company: 'Acme Corp',
      job_title: 'VP Engineering',
      tags: ['partner'],
    });
    expect(body.entity_refs).toEqual([
      { id: IDS.alex, type: 'Contact' },
      { id: IDS.sam, type: 'Contact' },
    ]);
  });

  it('find-contacts, nothing redacted: today keys plus the envelope', () => {
    const { body } = run('find-contacts', NOTHING);
    expect(body.contacts[0].emails).toEqual(['alex@acme.example']);
  });

  it('search-graph: Email/Phone/Note records keep id and type, lose name; total unchanged', () => {
    const { body } = run('search-graph', DEFAULTS);
    expect(body.total).toBe(5);
    expect(body.results).toHaveLength(5);
    const byId = new Map(body.results.map((r: Json) => [r.id, r]));
    expect(byId.get(IDS.email)).toEqual({
      id: IDS.email,
      type: 'Email',
      score: 0.8,
    });
    expect(byId.get(IDS.phone)).toEqual({
      id: IDS.phone,
      type: 'Phone',
      score: 0.7,
    });
    expect(byId.get(IDS.note)).toEqual({
      id: IDS.note,
      type: 'Note',
      score: 0.6,
    });
    expect(byId.get(IDS.acme)).toEqual({
      id: IDS.acme,
      type: 'Company',
      name: 'Acme Corp',
      score: 0.9,
    });
  });

  it.each([
    ['email', IDS.email],
    ['phone', IDS.phone],
    ['notes', IDS.note],
  ] as const)('only the %s kind drops only its record name', (kind, id) => {
    const { body } = run('query-entities', {
      redacted_fields: [kind],
      summaries_only: false,
    });
    const named = body.entities
      .filter((e: Json) => 'name' in e)
      .map((e: Json) => e.id);
    expect(named).not.toContain(id);
    expect(named).toHaveLength(3);
    expect(body.omitted_fields).toEqual([kind]);
  });

  it('get-contact, defaults: no phones, no emails, no notes; stats kept', () => {
    const { body } = run('get-contact', DEFAULTS);
    expect(body.contact.phones).toBeUndefined();
    expect(body.contact.emails).toBeUndefined();
    expect(body.notes).toBeUndefined();
    expect(body.contact.linkedin_url).toBe('https://linkedin.example/alex');
    expect(body.stats).toEqual({ total_relationships: 1, total_notes: 1 });
    expect(body.relationships[0].context).toBe('Met at the conference');
  });

  it('get-contact: known_personally survives the defaults and Summaries Only (Story 95.3)', () => {
    for (const settings of [DEFAULTS, { ...DEFAULTS, summaries_only: true }]) {
      expect(run('get-contact', settings).body.known_personally).toBe(true);
    }
  });

  it('get-contact, phone kind only: notes and emails stay', () => {
    const { body } = run('get-contact', {
      redacted_fields: ['phone'],
      summaries_only: false,
    });
    expect(body.contact.phones).toBeUndefined();
    expect(body.contact.emails).toEqual(['alex@acme.example']);
    expect(body.notes).toBe('Prefers calls in the morning');
  });

  it('get-contact, Summaries Only: contact = {id, type, name, company, summary}', () => {
    const { body } = run('get-contact', { ...DEFAULTS, summaries_only: true });
    expect(body.contact).toEqual({
      id: IDS.alex,
      type: 'Contact',
      name: 'Alex Rivera',
      company: 'Acme Corp',
      summary: 'VP Engineering at Acme Corp',
    });
    expect(body.relationships).toEqual([
      {
        type: 'knows',
        direction: 'outgoing',
        contact: {
          id: IDS.sam,
          type: 'Contact',
          name: 'Sam Okonkwo',
          company: null,
          summary: 'Contact',
        },
      },
    ]);
    expect(body.entity_refs).toContainEqual({ id: IDS.sam, type: 'Contact' });
    expect(body.stats).toEqual({ total_relationships: 1, total_notes: 1 });
    expect(body.notes).toBeUndefined();
  });

  it('find-path: ask_first is declared as a Contact ref', () => {
    const { body } = run('find-path', SUMMARIES);
    expect(body.ask_first).toBe(IDS.alex);
    expect(body.entity_refs).toContainEqual({ id: IDS.alex, type: 'Contact' });
  });

  it('link-contacts: from / to are declared as Contact refs', () => {
    const { body } = run('link-contacts', SUMMARIES);
    expect(body.entity_refs).toEqual([
      { id: IDS.alex, type: 'Contact' },
      { id: IDS.sam, type: 'Contact' },
    ]);
    expect(body.proposal.from.summary).toBe('Contact');
  });

  it.each([
    ['NOTHING', NOTHING],
    ['SUMMARIES', SUMMARIES],
  ] as const)(
    'link-contacts already_recorded (%s): `existing` survives, its from / to filtered like proposal.from',
    (_label, settings) => {
      const extra = { foo: 'undeclared', created_by: 'claude-code' };
      const refusal = {
        result: 'refused',
        reason: 'already_recorded',
        existing: {
          type: 'manages',
          from: { id: IDS.sam, name: 'Sam Okonkwo', ...extra },
          to: { id: IDS.alex, name: 'Alex Rivera', ...extra },
          ended: true,
          foo: 'undeclared',
        },
        message: 'Already recorded: these two contacts are already linked.',
      };
      const { body } = run('link-contacts', settings, refusal);
      // The same Contact through the proposal path, for the expected shape.
      const proposed = run('link-contacts', settings).body.proposal;

      expect(Object.keys(body.existing).sort()).toEqual([
        'ended',
        'from',
        'to',
        'type',
      ]);
      expect(body.existing.type).toBe('manages');
      expect(body.existing.ended).toBe(true);
      expect(body.existing.to).toEqual(proposed.from); // both Alex
      expect(body.existing.from).toEqual(proposed.to); // both Sam
      expect(body.existing.from).not.toHaveProperty('foo');
      expect(body.existing.from).not.toHaveProperty('created_by');
      expect(body.entity_refs).toEqual(
        expect.arrayContaining([
          { id: IDS.alex, type: 'Contact' },
          { id: IDS.sam, type: 'Contact' },
        ])
      );
    }
  );

  it('Summaries Only still drops the name of a redacted Email record', () => {
    const { body } = run('search-graph', { ...DEFAULTS, summaries_only: true });
    const email = body.results.find((r: Json) => r.id === IDS.email);
    expect(email).toEqual({
      id: IDS.email,
      type: 'Email',
      company: null,
      summary: 'Email',
    });
    const sam = run('find-contacts', SUMMARIES).body.contacts[1];
    expect(sam.summary).toBe('Contact');
  });

  it('get-relations: provenance stripped inside properties; observations only when redacted', () => {
    const relation = run('get-relations', DEFAULTS).body.relations[0];
    expect(relation.properties).toEqual({ title: 'VP' });
    expect(relation.foo).toBeUndefined();
    const kept = run('get-relations', NOTHING).body.relations[0];
    expect(kept.properties).toEqual({ title: 'VP', observations: ['x'] });
    expect(run('get-relations', SUMMARIES).body.relations[0]).toEqual({
      id: IDS.relation,
      type: 'works_at',
      from: IDS.alex,
      to: IDS.acme,
      is_current: 1,
      valid_from: '2026-01-01',
      valid_to: null,
    });
  });

  it('gap-analysis, Summaries Only: gap_type and severity kept, free text dropped (D5)', () => {
    const { body } = run('gap-analysis', SUMMARIES);
    expect(body.contacts[0].gaps[0]).toEqual({
      entity_id: IDS.alex,
      gap_type: 'missing_email',
      severity: 'medium',
      confidence: 0.9,
      days_since: null,
    });
    expect(body.entity_refs).toEqual([{ id: IDS.alex, type: 'Contact' }]);
  });

  it('propose-contact: the top-level email goes with the email kind', () => {
    const { body } = run('propose-contact', DEFAULTS);
    expect(body.email).toBeUndefined();
    expect(body.result).toBe('refused');
    expect(body.reason).toBe('already_contact');
    expect(body.legacy_status).toBe('already_contact');
    expect(body.contact.emails).toBeUndefined();
    expect(run('propose-contact', NOTHING).body.email).toBe(
      'alex@acme.example'
    );
  });

  it('propose-batch: each item keeps index and codes, its email goes with the email kind', () => {
    const { body } = run('propose-batch', DEFAULTS);
    expect(body.results).toHaveLength(3);
    expect(body.results[0]).toEqual({
      index: 0,
      result: 'proposed',
      suggestion_id: 'sug-1',
      possible_duplicate_of: IDS.sam,
    });
    expect(body.results[1]).toMatchObject({
      index: 1,
      result: 'refused',
      reason: 'already_contact',
      contact: { id: IDS.alex },
    });
    expect(body.results[1].contact.emails).toBeUndefined();
    expect(body.counts).toEqual({
      proposed: 1,
      refused_by_reason: { already_contact: 1, invalid: 1 },
      errors: 1,
    });
    expect(body.entity_refs).toEqual(
      expect.arrayContaining([
        { id: IDS.sam, type: 'Contact' },
        { id: IDS.alex, type: 'Contact' },
      ])
    );
    expect(run('propose-batch', NOTHING).body.results[1].email).toBe(
      'alex@acme.example'
    );
  });

  it('propose-batch: a failed item keeps its error text under the defaults and with nothing redacted', () => {
    const failure = (TOOL_FIXTURES['propose-batch'] as Json).results[2].error;
    expect(run('propose-batch', DEFAULTS).body.results[2].error).toBe(failure);
    expect(run('propose-batch', NOTHING).body.results[2].error).toBe(failure);
  });

  it('propose-batch: an error quoting a redacted address is nulled', () => {
    const payload = {
      results: [
        {
          index: 0,
          result: 'refused',
          reason: 'invalid',
          error: 'Error: no row for alex@acme.example',
        },
      ],
      counts: { proposed: 0, refused_by_reason: { invalid: 1 }, errors: 1 },
      message: 'm',
    };
    expect(
      run('propose-batch', DEFAULTS, payload).body.results[0].error
    ).toBeNull();
  });

  it('propose-batch: an over-limit refusal crosses whole', () => {
    const { body } = run('propose-batch', DEFAULTS, {
      result: 'refused',
      reason: 'over_limit',
      results: [],
      counts: { proposed: 0, refused_by_reason: {}, errors: 0 },
      message: 'A batch takes at most 500 people.',
    });
    expect(body).toMatchObject({
      result: 'refused',
      reason: 'over_limit',
      results: [],
      counts: { proposed: 0, refused_by_reason: {}, errors: 0 },
      message: 'A batch takes at most 500 people.',
    });
  });

  it('add-contact (already_contact echo): redacted like reads', () => {
    const { body } = run('add-contact', DEFAULTS);
    expect(body.contact.emails).toBeUndefined();
    expect(body.contact.phones).toBeUndefined();
    expect(body.reason).toBe('already_contact');
  });

  it('add-contact (Story 77.4): a proposal keeps its id and duplicate flag', () => {
    const { body } = run('add-contact', DEFAULTS, {
      result: 'proposed',
      suggestion_id: 'sug-1',
      possible_duplicate_of: IDS.alex,
      message: 'Queued for review.',
    });
    expect(body).toMatchObject({
      result: 'proposed',
      suggestion_id: 'sug-1',
      possible_duplicate_of: IDS.alex,
    });
    expect(body.entity_refs).toEqual([{ id: IDS.alex, type: 'Contact' }]);
  });
});

describe('applyResponseFilter: addresses in names and free-form bags (review)', () => {
  const ADDRESS = 'ada@analytical.example';

  it('gap-analysis: a contact whose display name falls back to its email leaks no address', () => {
    const payload = {
      counts: {},
      contacts: [
        {
          entity_id: IDS.alex,
          display_name: ADDRESS,
          last_interaction_at: null,
          gaps: [],
        },
      ],
      total_contacts: 1,
      page: 1,
      page_size: 50,
      has_more: false,
    };
    for (const settings of [DEFAULTS, { ...DEFAULTS, summaries_only: true }]) {
      const { result, body } = run('gap-analysis', settings, payload);
      expect(result.content[0].text).not.toContain(ADDRESS);
      expect(body.contacts[0].display_name).toBeNull();
    }
    expect(
      run('gap-analysis', NOTHING, payload).body.contacts[0]
    ).toMatchObject({ display_name: ADDRESS });
  });

  it('search-graph: a record whose name is an address leaks no address, in either mode', () => {
    const payload = {
      results: [
        {
          type: 'Contact',
          id: IDS.sam,
          first_name: `<${ADDRESS}>.`,
          last_name: '',
          name: ADDRESS,
          score: 1,
        },
        { id: IDS.acme, type: 'Company', name: 'Mail Inc.', score: 0.5 },
      ],
      total: 2,
    };
    for (const settings of [DEFAULTS, { ...DEFAULTS, summaries_only: true }]) {
      const { result, body } = run('search-graph', settings, payload);
      expect(result.content[0].text).not.toContain(ADDRESS);
      expect(body.results[0].name).toBeNull();
      expect(body.results[1].name).toBe('Mail Inc.');
    }
    const open = run('search-graph', NOTHING, payload).body.results[0];
    expect(open.name).toBe(ADDRESS);
  });

  it('get-relations: redacted-kind keys inside properties go; kept when nothing is redacted', () => {
    const payload = {
      relations: [
        {
          id: IDS.relation,
          type: 'knows',
          from: IDS.alex,
          to: IDS.sam,
          properties: {
            context: 'Fair',
            email: 'a@b.example',
            phones: ['+41 79 000 00 02'],
            notes: 'n',
          },
        },
      ],
      total: 1,
      truncated: false,
    };
    expect(
      run('get-relations', DEFAULTS, payload).body.relations[0].properties
    ).toEqual({ context: 'Fair' });
    expect(
      run('get-relations', NOTHING, payload).body.relations[0].properties
    ).toEqual(payload.relations[0].properties);
  });
});

describe('applyResponseFilter: errors and failures', () => {
  it('an error result keeps its text and only gains the marker', () => {
    const notFound = recordNotFoundResponse(IDS.alex);
    const result = applyResponseFilter(
      { name: 'get-contact' },
      notFound,
      DEFAULTS
    );
    expect(result).toEqual({ ...notFound, _meta: { via: 'PersonalFLOW' } });
  });

  it.each([
    ['an unknown tool', 'no-such-tool', textResponse({ a: 1 })],
    [
      'a non-JSON text',
      'find-contacts',
      { content: [{ type: 'text' as const, text: 'raw alex@acme.example' }] },
    ],
    ['a JSON array', 'find-contacts', textResponse([1])],
    [
      'two content items',
      'find-contacts',
      {
        content: [
          { type: 'text' as const, text: '{}' },
          { type: 'text' as const, text: '{}' },
        ],
      },
    ],
  ])(
    '%s returns the generic failure, never the raw data',
    (_label, name, result) => {
      const filtered = applyResponseFilter({ name }, result, DEFAULTS);
      expect(filtered).toEqual({
        ...errorResponse(HANDLER_FAILED_MESSAGE),
        _meta: { via: 'PersonalFLOW' },
      });
    }
  );

  it('a key with a non-matching shape is dropped, not passed through', () => {
    const { body } = run('find-contacts', DEFAULTS, {
      contacts: 'alex@acme.example',
      total: 1,
    });
    expect(body.contacts).toBeUndefined();
    expect(body.total).toBe(1);
  });
});
