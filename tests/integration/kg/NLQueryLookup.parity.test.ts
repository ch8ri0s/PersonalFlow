// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.5 — a phone or email lookup asked in plain language returns the
 * same contacts as the contacts search box, on a real migrated database:
 * `NLQueryExecutor.executeLookup(term)` against the Contact-typed results of
 * `SearchServiceFacade.searchContacts(term, { Contact + Company, 50 })`.
 * No model is involved.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import type { RelationshipService } from '../../../src/services/kg/RelationshipService.types';
import { NLQueryExecutor } from '../../../src/services/kg/intelligence/NLQueryExecutor';
import { findLookupTerm } from '../../../src/services/kg/intelligence/nl-query-lookup';
import {
  createTestDatabase,
  teardownTestDatabase,
  type TestDatabase,
} from '../../helpers/test-database';
import { createSearchServiceFacade } from '../../helpers/facade-factory';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../src/services/kg/contacts/phoneNumberUtils';

const CONTACTS = [
  {
    id: 'c-anna',
    name: 'Anna Muster',
    email: 'anna@example.com',
    number: '+41791234567',
  },
  {
    id: 'c-ben',
    name: 'Ben Muster',
    email: 'ben@example.com',
    number: '+41791234567',
  },
  {
    id: 'c-carla',
    name: 'Carla Other',
    email: 'carla@other.org',
    number: '+41785550000',
  },
];

function seed(db: TestDatabase): void {
  const raw = db.instance;
  const insertEntity = raw.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current)
     VALUES (?, ?, ?, ?, 1)`
  );
  const insertRelation = raw.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, ?, '{}', 1)`
  );
  raw.transaction(() => {
    for (const contact of CONTACTS) {
      const [first_name, last_name] = contact.name.split(' ');
      insertEntity.run(
        contact.id,
        'Contact',
        contact.name,
        JSON.stringify({ first_name, last_name, email: contact.email })
      );
      insertEntity.run(
        `p-${contact.id}`,
        'Phone',
        contact.number,
        JSON.stringify({ number: contact.number, country: 'CH' })
      );
      insertRelation.run(
        `rp-${contact.id}`,
        contact.id,
        `p-${contact.id}`,
        'has_phone'
      );
    }
    // A company that matches the same email text: the box (Contact +
    // Company) finds it, a lookup (contacts only) must not.
    insertEntity.run(
      'co-example',
      'Company',
      'Example AG',
      JSON.stringify({ email: 'anna@example.com', phone: '+41791234567' })
    );
  })();
}

describe('NL lookup parity with the contacts search box (Story 91.5)', () => {
  let db: TestDatabase;
  let facade: SearchServiceFacade;
  let executor: NLQueryExecutor;

  beforeAll(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    facade = createSearchServiceFacade(db.instance);
    await facade.initialize();
    seed(db);
    executor = new NLQueryExecutor(facade, {} as RelationshipService);
    setSystemDefaultCountry('CH');
  }, 60_000);

  afterAll(async () => {
    _resetSystemDefaultCountryForTest();
    await teardownTestDatabase(db);
  });

  async function boxContactIds(term: string): Promise<string[]> {
    const result = await facade.searchContacts(term, {
      entity_types: ['Contact', 'Company'],
      limit: 50,
    });
    expect(result.success).toBe(true);
    return (result.data ?? [])
      .filter((hit) => hit.entity.type === 'Contact')
      .map((hit) => hit.entity.id);
  }

  it.each([
    ['who has +41 (79) 123-45-67?', '+41 (79) 123-45-67', ['c-anna', 'c-ben']],
    ['who has 079 123 45 67', '079 123 45 67', ['c-anna', 'c-ben']],
    ['whose email is anna@example.com?', 'anna@example.com', ['c-anna']],
  ])('%j answers like the search box', async (question, term, expected) => {
    expect(findLookupTerm(question)).toBe(term);

    const lookup = await executor.executeLookup(term);
    const lookupIds = lookup.results.map((item) => item.entity_id);

    expect(lookup.answered_by).toBe('lookup');
    expect(lookupIds).toEqual(await boxContactIds(term));
    expect([...lookupIds].sort()).toEqual(expected);
    expect(lookupIds).not.toContain('co-example');
  });
});
