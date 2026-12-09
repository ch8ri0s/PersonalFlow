// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.3 — release gate SM-L3 (NFR-CF3) and NFR-CF1: on an install with
 * no model, the name, email and phone lookups (FR-L12–L14) find the right
 * contacts on a real migrated database of 10,000 contacts, each in under
 * 1 s, through `SearchServiceFacade` → `ContactLookupService` →
 * `ContactEmailRepository` / `ContactPhoneRepository`. The facade is built with no embedding service,
 * no vector store and no AI provider, so nothing here can reach a model.
 *
 * Pass or fail; rerun at release with `npm run test:release-gate`.
 */
import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { performance } from 'node:perf_hooks';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import type { SearchResult } from '../../../src/services/kg/SearchService.types';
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

const CONTACT_COUNT = 10_000;
const LOOKUP_BUDGET_MS = 1000;
/** The contacts search box's cap (`useContactTextSearch` default). */
const BOX_LIMIT = 50;

interface Fixture {
  id: string;
  name: string;
  /** Addresses stored as `Email` entities behind `has_email`. */
  emails?: string[];
  /** An address stored only on the contact's own `properties.email`. */
  propertyEmail?: string;
  phone?: { number: string; country: string | null };
  isCurrent?: number;
  deletedAt?: string;
}

const FIXTURES: Fixture[] = [
  {
    id: 'c-zoe',
    name: 'Zoé Lefèvre',
    emails: ['zoe.lefevre@example.org'],
    phone: { number: '+41791234567', country: 'CH' },
  },
  { id: 'c-bjorn', name: 'Björn Ångström', emails: ['bjorn@nordic.se'] },
  {
    id: 'c-prop',
    name: 'Prop Only',
    propertyEmail: 'Prop.Only@Legacy-Mail.com',
  },
  {
    id: 'c-gone',
    name: 'Zoé Gone',
    emails: ['zoe.gone@example.org'],
    isCurrent: 0,
  },
  {
    id: 'c-deleted',
    name: 'Zoé Deleted',
    emails: ['zoe.deleted@example.org'],
    // Every delete writer sets both (EntityLifecycleService).
    isCurrent: 0,
    deletedAt: '2026-12-01 00:00:00',
  },
];

function seed(db: TestDatabase): void {
  const raw = db.instance;
  const insertEntity = raw.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertRelation = raw.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, ?, '{}', 1)`
  );
  const add = (contact: Fixture) => {
    const [first_name, last_name] = contact.name.split(' ');
    const properties: Record<string, string> = { first_name, last_name };
    if (contact.propertyEmail) properties.email = contact.propertyEmail;
    insertEntity.run(
      contact.id,
      'Contact',
      contact.name,
      JSON.stringify(properties),
      contact.isCurrent ?? 1,
      contact.deletedAt ?? null
    );
    (contact.emails ?? []).forEach((address, index) => {
      const emailId = `e-${contact.id}-${index}`;
      insertEntity.run(
        emailId,
        'Email',
        address,
        JSON.stringify({ address }),
        1,
        null
      );
      insertRelation.run(
        `re-${contact.id}-${index}`,
        contact.id,
        emailId,
        'has_email'
      );
    });
    if (contact.phone) {
      const phoneId = `p-${contact.id}`;
      insertEntity.run(
        phoneId,
        'Phone',
        contact.phone.number,
        JSON.stringify(contact.phone),
        1,
        null
      );
      insertRelation.run(`rp-${contact.id}`, contact.id, phoneId, 'has_phone');
    }
  };

  raw.transaction(() => {
    for (const fixture of FIXTURES) add(fixture);
    for (let i = 0; i < CONTACT_COUNT - FIXTURES.length; i++) {
      add({
        id: `c-bulk-${i}`,
        name: `Bulk Person${i}`,
        emails: [`bulk.person${i}@gmail.com`],
        phone: {
          number: `+4178${String(i).padStart(7, '0')}`,
          country: 'CH',
        },
      });
    }
  })();
}

describe('SM-L3 release gate: lookups with no model on 10,000 contacts', () => {
  let db: TestDatabase;
  let facade: SearchServiceFacade;

  beforeAll(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    // No transformers / vector store / AI provider: no model anywhere.
    facade = createSearchServiceFacade(db.instance);
    await facade.initialize();
    seed(db);
  }, 120_000);

  afterAll(async () => {
    await teardownTestDatabase(db);
  });

  afterEach(() => {
    _resetSystemDefaultCountryForTest();
  });

  /** Run the box search, assert the budget, return the ids. */
  async function timedSearch(
    query: string,
    limit = BOX_LIMIT
  ): Promise<string[]> {
    const started = performance.now();
    const result = await facade.searchContacts(query, {
      entity_types: ['Contact', 'Company'],
      limit,
    });
    const elapsed = performance.now() - started;
    expect(result.success).toBe(true);
    expect(elapsed).toBeLessThan(LOOKUP_BUDGET_MS);
    return (result.data ?? []).map((hit: SearchResult) => hit.entity.id);
  }

  it('seeds 10,000 contacts', () => {
    const row = db.instance
      .prepare(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
      .get() as { n: number };
    expect(row.n).toBe(CONTACT_COUNT);
  });

  describe('name (FR-L12)', () => {
    it.each([['Zoé'], ['zoe'], ['ZOE'], ['lefevre'], ['zoe lef']])(
      'finds Zoé Lefèvre from %j, never a deleted contact',
      async (query) => {
        expect(await timedSearch(query)).toEqual(['c-zoe']);
      }
    );

    it('folds accents beyond é ("bjorn angstrom")', async () => {
      expect(await timedSearch('bjorn angstrom')).toEqual(['c-bjorn']);
    });

    it('caps a word both FTS and the email leg match ~10,000 times', async () => {
      // "person" prefixes every bulk name and is in every bulk address.
      const ids = await timedSearch('person', BOX_LIMIT + 1);
      expect(ids).toHaveLength(BOX_LIMIT + 1);
    });

    it('finds a bulk contact by full name', async () => {
      expect(await timedSearch('Bulk Person4242')).toContain('c-bulk-4242');
    });
  });

  describe('email (FR-L14)', () => {
    it('finds a contact by a full address stored as an Email entity', async () => {
      expect(await timedSearch('zoe.lefevre@example.org')).toEqual(['c-zoe']);
    });

    it('finds a contact by part of an address', async () => {
      expect(await timedSearch('lefevre@exa')).toEqual(['c-zoe']);
      expect(await timedSearch('bulk.person4242@')).toEqual(['c-bulk-4242']);
    });

    it("finds an address kept only on the contact's properties, any case", async () => {
      expect(await timedSearch('prop.only@legacy-mail.com')).toEqual([
        'c-prop',
      ]);
    });

    it('caps a query matching ~10,000 addresses', async () => {
      const ids = await timedSearch('@gmail.com', BOX_LIMIT + 1);
      expect(ids).toHaveLength(BOX_LIMIT + 1);
    });
  });

  describe('phone (FR-L13)', () => {
    it('finds the Swiss number in national form', async () => {
      setSystemDefaultCountry('CH');
      expect(await timedSearch('079 123 45 67')).toEqual(['c-zoe']);
    });
  });

  describe('empty query', () => {
    it.each([[''], ['   ']])('lists nothing for %j', async (query) => {
      expect(await timedSearch(query)).toEqual([]);
    });
  });
});
