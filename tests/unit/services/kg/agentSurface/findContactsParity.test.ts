// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.6 — assistants find the same contacts as search (FR-L23).
 *
 * Real SQLite, the real `SearchServiceFacade` (no semantic service, no
 * model) and the real `find-contacts` catalog handler over a real
 * `AgentReadService`. For each lookup, the tool's contact ids equal the
 * in-app call the contacts box makes (`Contact` + `Company`, cap 50)
 * restricted to Contact rows, minus the out-of-scope matches; where the
 * matrix says a match must be hidden, that set is non-empty, so the test
 * cannot pass by both sides returning nothing.
 *
 * The parity cases run for an assistant that receives emails and phones. An
 * assistant whose settings omit a kind (or Summaries Only, or no settings
 * at all) never matches on it, so a hit cannot reveal a value it would not
 * receive (FR-L23 redaction).
 *
 * Every contact comes from a CSV or vCard import (`source`), with emails and
 * phones as `Email {address}` / `Phone {number, country}` entities linked by
 * `has_email` / `has_phone`, the shape the importer writes.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import Database from 'better-sqlite3';
import { createKgCoreSchema } from '../../../../helpers/kg-core-schema';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
} from '../../../../helpers/facade-factory';
import { up as addEntitySensitivity } from '../../../../../src/database/migrations/20261116000000-add-entity-sensitivity';
import { AgentReadService } from '../../../../../src/services/kg/agentSurface/AgentReadService';
import { AgentScopeRepository } from '../../../../../src/repositories/AgentScopeRepository';
import { CrmSummaryService } from '../../../../../src/services/kg/intelligence/CrmSummaryService';
import { CrmSummaryRepository } from '../../../../../src/repositories/CrmSummaryRepository';
import type { SearchServiceFacade } from '../../../../../src/services/kg/SearchServiceFacade';
import type { AgentReadScope } from '../../../../../src/types/kg/agentReadScope';
import type { AgentHandlerServices } from '../../../../../src/mcp/catalog/handlerTypes';
import { createFindContactsHandler } from '../../../../../src/mcp/plugins/contacts/tools/findContacts';
import {
  lookupMatchingFor,
  type ResponseFilterSettings,
} from '../../../../../src/mcp/catalog/responseFilter';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../../src/services/kg/contacts/phoneNumberUtils';

type Props = Record<string, unknown>;

const CONTACTS: Array<[string, string, Props, 'csv' | 'vcard']> = [
  [
    'zoe',
    'Zoé Lefèvre',
    { first_name: 'Zoé', last_name: 'Lefèvre', tags: ['vip'] },
    'csv',
  ],
  [
    'zack',
    'Zack Prop',
    {
      first_name: 'Zack',
      last_name: 'Prop',
      email: 'Prop.Only@Legacy-Mail.com',
    },
    'vcard',
  ],
  ['ursula', 'Ursula Raw', { first_name: 'Ursula', last_name: 'Raw' }, 'csv'],
  ['sam', 'Sam Rivers', { first_name: 'Sam', last_name: 'Rivers' }, 'vcard'],
  ['bob', 'Bob Visible', { first_name: 'Bob', last_name: 'Visible' }, 'csv'],
  ['dora', 'Dora Shared', { first_name: 'Dora', last_name: 'Shared' }, 'csv'],
  // A number only in `properties` (no Phone entity): only the text leg
  // can find it.
  [
    'pia',
    'Pia Number',
    { first_name: 'Pia', last_name: 'Number', phone: '+41 78 765 43 21' },
    'vcard',
  ],
  // Contact details under keys that do not look like one, one nested.
  [
    'quinn',
    'Quinn Freeform',
    {
      first_name: 'Quinn',
      last_name: 'Freeform',
      notes: 'call 079 555 12 34 after six',
      contact_info: { primary: 'quinn@hidden-mail.example' },
    },
    'csv',
  ],
  [
    'vera',
    'Vera Employed',
    {
      first_name: 'Vera',
      last_name: 'Employed',
      company: 'Acme',
      company_id: 'acme',
    },
    'vcard',
  ],
  // Sensitive: matches `zoe`, `lefevre@exa` and every `…4567` phone lookup.
  [
    'secret',
    'Zoé Secret',
    { first_name: 'Zoé', last_name: 'Secret', tags: ['vip'] },
    'csv',
  ],
];

const EMAILS: Array<[string, string, string]> = [
  ['e-zoe', 'zoe', 'zoe.lefevre@example.org'],
  ['e-secret', 'secret', 'lefevre@example.net'],
  ['e-bob-sensitive', 'bob', 'bob.hidden@example.org'],
  ['e-shared', 'dora', 'team.inbox@example.com'],
];

const PHONES: Array<[string, string, string, string | null]> = [
  ['p-zoe', 'zoe', '+41791234567', 'CH'],
  ['p-sam', 'sam', '+15551234567', 'US'],
  // Left unparsed by the E.164 migration: matched on its digits.
  ['p-ursula', 'ursula', '12-34-5678', null],
  ['p-secret', 'secret', '+41791234567', 'CH'],
  ['p-bob-sensitive', 'bob', '+41225556677', 'CH'],
  ['p-shared', 'dora', '+41214443322', 'CH'],
];

const SENSITIVE_IDS = ['secret', 'acme', 'e-bob-sensitive', 'p-bob-sensitive'];

function createParityDb(): Database.Database {
  const raw = new Database(':memory:');
  createKgCoreSchema(raw);
  addEntitySensitivity(raw as never);
  const entity = raw.prepare(
    `INSERT INTO entities (id, type, name, properties, source) VALUES (?, ?, ?, ?, ?)`
  );
  const relation = raw.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type) VALUES (?, ?, ?, ?)`
  );
  for (const [id, name, props, source] of CONTACTS) {
    entity.run(id, 'Contact', name, JSON.stringify(props), source);
  }
  entity.run(
    'acme',
    'Company',
    'Acme',
    JSON.stringify({ name: 'Acme' }),
    'csv'
  );
  relation.run('r-vera-acme', 'vera', 'acme', 'works_at');
  for (const [id, contact, address] of EMAILS) {
    entity.run(id, 'Email', address, JSON.stringify({ address }), 'csv');
    relation.run(`r-${id}`, contact, id, 'has_email');
  }
  for (const [id, contact, number, country] of PHONES) {
    entity.run(id, 'Phone', number, JSON.stringify({ number, country }), 'csv');
    relation.run(`r-${id}`, contact, id, 'has_phone');
  }
  // The same Phone entity is also the Sensitive contact's.
  relation.run('r-p-shared-secret', 'secret', 'p-shared', 'has_phone');
  // The same Email entity is also the Sensitive contact's.
  relation.run('r-e-shared-secret', 'secret', 'e-shared', 'has_email');
  const mark = raw.prepare(
    `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES (?, '2026-12-11')`
  );
  for (const id of SENSITIVE_IDS) mark.run(id);
  return raw;
}

describe('find-contacts parity with in-app search (Story 90.6)', () => {
  let raw: Database.Database;
  let searchService: SearchServiceFacade;
  let scope: AgentReadScope;
  let findContacts: ReturnType<typeof createFindContactsHandler>;

  beforeAll(async () => {
    setSystemDefaultCountry('CH');
    raw = createParityDb();
    const wrapper = createDatabaseWrapper(raw);
    const entityService = createEntityServiceFacade(raw, wrapper);
    const relationshipService = createRelationshipServiceFacade(raw, {
      dbWrapper: wrapper,
    });
    searchService = createSearchServiceFacade(raw);
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
    raw.exec(`INSERT INTO entities_fts(entities_fts) VALUES('rebuild')`);
    const agentReadService = new AgentReadService({
      db: wrapper,
      scopeRepository: new AgentScopeRepository(wrapper),
      entityService,
      relationshipService,
      searchService,
      duplicateDetectionService: { runFullScan: vi.fn() },
      crmSummaryService: new CrmSummaryService(
        new CrmSummaryRepository(wrapper)
      ),
      noteFileService: { readNote: vi.fn() },
    });
    scope = agentReadService.buildScope();
    findContacts = createFindContactsHandler({
      agentReadService,
    } as unknown as AgentHandlerServices);
  });

  afterAll(() => {
    raw.close();
    _resetSystemDefaultCountryForTest();
  });

  /** The contacts box: Contact + Company, cap 50, Contact rows only. */
  async function inAppIds(query: string): Promise<string[]> {
    const result = await searchService.searchContacts(query, {
      entity_types: ['Contact', 'Company'],
      limit: 50,
    });
    expect(result.success).toBe(true);
    return (result.data ?? [])
      .filter((hit) => hit.entity.type === 'Contact')
      .map((hit) => hit.entity.id);
  }

  /** Receives every kind: the parity baseline. */
  const ALL_VISIBLE: ResponseFilterSettings = {
    redacted_fields: [],
    summaries_only: false,
  };

  async function toolIds(
    args: { query: string; tag?: string },
    /** `null`: the call carries no settings. */
    filter_settings: ResponseFilterSettings | null = ALL_VISIBLE
  ): Promise<string[]> {
    const response = await findContacts({ ...args, limit: 50 }, {
      scope,
      // As the gate derives it from the settings its filter applies.
      ...(filter_settings
        ? { contact_lookup: lookupMatchingFor(filter_settings) }
        : {}),
    } as never);
    expect(response.isError).toBeFalsy();
    const body = JSON.parse((response.content[0] as { text: string }).text) as {
      contacts: Array<{ id: string }>;
    };
    return body.contacts.map((c) => c.id);
  }

  const CASES: Array<{
    name: string;
    query: string;
    found: string[];
    outOfScope: string[];
  }> = [
    {
      name: 'name, accent and case folded',
      query: 'zoe',
      found: ['zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'partial address on an Email entity',
      query: 'lefevre@exa',
      found: ['zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'address only in properties.email, any case',
      query: 'prop.only@legacy-mail.com',
      found: ['zack'],
      outOfScope: [],
    },
    {
      name: 'formatted international phone',
      query: '+41 (79) 123-45-67',
      found: ['zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'national phone, system country CH',
      query: '0791234567',
      found: ['zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'four-digit partial phone, unparsed number included',
      query: '4567',
      found: ['sam', 'ursula', 'zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'a visible contact’s address on a Sensitive Email',
      query: 'bob.hidden@example.org',
      found: [],
      outOfScope: ['bob'],
    },
    {
      name: 'a visible contact’s number on a Sensitive Phone',
      query: '022 555 66 77',
      found: [],
      outOfScope: ['bob'],
    },
    {
      name: 'a Phone shared with a Sensitive contact',
      query: '+41 21 444 33 22',
      found: [],
      outOfScope: ['dora', 'secret'],
    },
    {
      name: 'an Email shared with a Sensitive contact',
      query: 'team.inbox@example.com',
      found: [],
      outOfScope: ['dora', 'secret'],
    },
    {
      name: 'name and partial phone in one query',
      query: 'zoe 4567',
      found: ['sam', 'ursula', 'zoe'],
      outOfScope: ['secret'],
    },
    {
      name: 'a hidden employer',
      query: 'Acme',
      found: [],
      outOfScope: ['vera'],
    },
  ];

  it.each(CASES)(
    '$name: tool ids = in-app ids minus out-of-scope',
    async ({ query, found, outOfScope }) => {
      const inApp = await inAppIds(query);
      const tool = await toolIds({ query });

      expect([...inApp].sort()).toEqual([...found, ...outOfScope].sort());
      expect(tool.sort()).toEqual(
        inApp.filter((id) => !outOfScope.includes(id)).sort()
      );
      for (const id of outOfScope) expect(tool).not.toContain(id);
    }
  );

  it('blank query with a tag lists the tagged in-scope contacts', async () => {
    expect(await toolIds({ query: '', tag: 'vip' })).toEqual(['zoe']);
  });

  describe('redaction: a kind the assistant does not receive is never matched', () => {
    const PHONES_HIDDEN: ResponseFilterSettings = {
      redacted_fields: ['phone'],
      summaries_only: false,
    };
    const EMAILS_HIDDEN: ResponseFilterSettings = {
      redacted_fields: ['email'],
      summaries_only: false,
    };

    it.each(['+41 (79) 123-45-67', '0791234567', '4567', '+41791234567'])(
      'phones hidden: phone query %s returns nothing',
      async (query) => {
        expect(await toolIds({ query })).not.toEqual([]);
        expect(await toolIds({ query }, PHONES_HIDDEN)).toEqual([]);
      }
    );

    it.each(['lefevre@exa', 'prop.only@legacy-mail.com', '@example.org'])(
      'emails hidden: email query %s returns nothing',
      async (query) => {
        expect(await toolIds({ query })).not.toEqual([]);
        expect(await toolIds({ query }, EMAILS_HIDDEN)).toEqual([]);
      }
    );

    it('a hidden kind leaves the other lookups intact', async () => {
      expect(await toolIds({ query: 'zoe' }, PHONES_HIDDEN)).toEqual(
        await toolIds({ query: 'zoe' })
      );
      expect(await toolIds({ query: 'lefevre@exa' }, PHONES_HIDDEN)).toEqual([
        'zoe',
      ]);
      expect(await toolIds({ query: '0791234567' }, EMAILS_HIDDEN)).toEqual([
        'zoe',
      ]);
      // Mixed: the name still matches, the phone run is dropped.
      expect(await toolIds({ query: 'zoe 4567' }, PHONES_HIDDEN)).toEqual([
        'zoe',
      ]);
    });

    it('Summaries Only, or no settings on the call, matches no phone or email', async () => {
      const summaries: ResponseFilterSettings = {
        redacted_fields: [],
        summaries_only: true,
      };
      for (const settings of [summaries, null]) {
        expect(await toolIds({ query: '0791234567' }, settings)).toEqual([]);
        expect(await toolIds({ query: 'lefevre@exa' }, settings)).toEqual([]);
        expect(await toolIds({ query: 'zoe' }, settings)).toEqual(['zoe']);
      }
    });

    it.each(['prop.only', 'only legacy-mail.com', 'legacy-mail'])(
      'emails hidden: %s finds nobody whose only match is a stored email (text leg)',
      async (query) => {
        expect(await toolIds({ query })).toEqual(['zack']);
        expect(await toolIds({ query }, EMAILS_HIDDEN)).toEqual([]);
      }
    );

    it.each([
      ['in digit groups', '78 765 43 21'],
      ['with its country code', '+41 78 765 43 21'],
      ['after 64 characters of padding', `${' '.repeat(70)}78 765 43 21`],
    ])(
      'phones hidden: a number %s finds nobody whose only match is a stored phone (text leg)',
      async (_label, query) => {
        expect(await toolIds({ query })).toEqual(['pia']);
        expect(await toolIds({ query }, PHONES_HIDDEN)).toEqual([]);
      }
    );

    it('names still match with every kind hidden', async () => {
      const strict: ResponseFilterSettings = {
        redacted_fields: ['email', 'phone'],
        summaries_only: false,
      };
      expect(await toolIds({ query: 'pia' }, strict)).toEqual(['pia']);
      expect(await toolIds({ query: 'zack prop' }, strict)).toEqual(['zack']);
      expect(await toolIds({ query: 'zoé lefèvre' }, strict)).toEqual(['zoe']);
    });

    it.each([
      ['a phone in notes', '079 555 12', PHONES_HIDDEN],
      ['a nested email', 'hidden-mail', EMAILS_HIDDEN],
    ] as const)(
      '%s, with the kind hidden, is never matched',
      async (_label, query, hidden) => {
        expect(await toolIds({ query })).toEqual(['quinn']);
        expect(await toolIds({ query }, hidden)).toEqual([]);
      }
    );

    it.each([
      ['email', EMAILS_HIDDEN],
      ['phone', PHONES_HIDDEN],
      ['contact_info', EMAILS_HIDDEN],
    ] as const)(
      'a query matching only a field name (%s) finds nobody with the kind hidden',
      async (query, hidden) => {
        expect(await toolIds({ query }, hidden)).toEqual([]);
      }
    );

    it('a visible field still matches with the other kind hidden', async () => {
      expect(await toolIds({ query: 'hidden-mail' }, PHONES_HIDDEN)).toEqual([
        'quinn',
      ]);
      expect(await toolIds({ query: 'quinn' }, PHONES_HIDDEN)).toEqual([
        'quinn',
      ]);
    });

    // Last: drops the FTS table, so the text leg runs its LIKE fallback.
    it('the LIKE fallback is filtered the same way', async () => {
      raw.exec('DROP TABLE entities_fts');
      expect(await toolIds({ query: 'Legacy-Mail' })).toEqual(['zack']);
      expect(await toolIds({ query: 'Legacy-Mail' }, EMAILS_HIDDEN)).toEqual(
        []
      );
      expect(await toolIds({ query: '765 43' })).toEqual(['pia']);
      expect(await toolIds({ query: '765 43' }, PHONES_HIDDEN)).toEqual([]);
      expect(await toolIds({ query: 'Pia' }, PHONES_HIDDEN)).toEqual(['pia']);
    });
  });
});
