// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.4 — find a contact by phone, whatever the formatting, on a real
 * migrated database of 10,000 contacts (unparsed and extension numbers
 * included), through `SearchServiceFacade` → `ContactLookupService` →
 * `ContactPhoneRepository`. No model is involved. Every lookup must return
 * in under 1 s (AC 2); this is the release-gate pass/fail check for phone.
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

/** Named fixtures, on top of the bulk population. */
const FIXTURES = [
  {
    id: 'c-alice',
    name: 'Alice Martin',
    number: '+41791234567',
    country: 'CH',
  },
  { id: 'c-sam', name: 'Sam Rivers', number: '+15551234567', country: 'US' },
  { id: 'c-ursula', name: 'Ursula Raw', number: '12-34-5678', country: null },
  {
    id: 'c-eva',
    name: 'Eva Extension',
    number: '+41795556677 ext. 12',
    country: 'CH',
  },
  {
    id: 'c-gone',
    name: 'Gone Contact',
    number: '+41791234567',
    country: 'CH',
    isCurrent: 0,
  },
  {
    id: 'c-deleted',
    name: 'Deleted Contact',
    number: '+41791234567',
    country: 'CH',
    deletedAt: '2026-12-01 00:00:00',
  },
];

/** The bulk number of contact `i`: E.164, raw national, or with an extension. */
function bulkNumber(i: number): { number: string; country: string | null } {
  const tail = String(i).padStart(7, '0');
  if (i % 10 === 0) {
    return {
      number: `(078) ${tail.slice(0, 3)} ${tail.slice(3)}`,
      country: null,
    };
  }
  if (i % 7 === 0) return { number: `+4178${tail} x${i % 100}`, country: 'CH' };
  return { number: `+4178${tail}`, country: 'CH' };
}

function seed(db: TestDatabase): void {
  const raw = db.instance;
  const insertEntity = raw.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertRelation = raw.prepare(
    `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
     VALUES (?, ?, ?, 'has_phone', '{}', 1)`
  );
  const add = (contact: {
    id: string;
    name: string;
    number: string;
    country: string | null;
    isCurrent?: number;
    deletedAt?: string;
  }) => {
    const [first_name, last_name] = contact.name.split(' ');
    insertEntity.run(
      contact.id,
      'Contact',
      contact.name,
      JSON.stringify({ first_name, last_name }),
      contact.isCurrent ?? 1,
      contact.deletedAt ?? null
    );
    insertEntity.run(
      `p-${contact.id}`,
      'Phone',
      contact.number,
      JSON.stringify({ number: contact.number, country: contact.country }),
      1,
      null
    );
    insertRelation.run(`r-${contact.id}`, contact.id, `p-${contact.id}`);
  };

  raw.transaction(() => {
    for (const fixture of FIXTURES) add(fixture);
    for (let i = 0; i < CONTACT_COUNT - FIXTURES.length; i++) {
      add({ id: `c-bulk-${i}`, name: `Bulk Person${i}`, ...bulkNumber(i) });
    }
  })();
}

describe('ContactLookupService phone search on 10,000 contacts', () => {
  let db: TestDatabase;
  let facade: SearchServiceFacade;

  beforeAll(async () => {
    db = await createTestDatabase({ mode: 'memory' });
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
  async function timedSearch(query: string, limit = 50): Promise<string[]> {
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

  it('seeds 10,000 current-or-deleted contacts, each with a phone', () => {
    const row = db.instance
      .prepare(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact'`)
      .get() as { n: number };
    expect(row.n).toBe(CONTACT_COUNT);
  });

  it.each([
    ['079 123 45 67'],
    ['+41 (79) 123-45-67'],
    ['0041791234567'],
    ['0791234567'],
  ])(
    'finds the Swiss number from %j, never a deleted contact',
    async (query) => {
      setSystemDefaultCountry('FR');
      const ids = await timedSearch(query);
      expect(ids).toEqual(['c-alice']);
    }
  );

  it('finds a US number typed in national form', async () => {
    setSystemDefaultCountry('US');
    expect(await timedSearch('(555) 123-4567')).toEqual(['c-sam']);
  });

  it('ignores the extension in the query and in the stored number', async () => {
    setSystemDefaultCountry('CH');
    expect(await timedSearch('079 555 66 77 x123')).toEqual(['c-eva']);
    expect(await timedSearch('079 123 45 67 ext. 4')).toEqual(['c-alice']);
  });

  it('matches an unparsed stored number on its digits', async () => {
    setSystemDefaultCountry('CH');
    expect(await timedSearch('345678')).toContain('c-ursula');
  });

  it('matches raw national bulk numbers and caps a broad partial query', async () => {
    setSystemDefaultCountry('CH');
    // Bulk 4560 is stored raw "(078) 000 4560" — digits "0780004560".
    expect(await timedSearch('078 000 45 60')).toEqual(['c-bulk-4560']);
    // "4178" is in ~9,000 stored numbers: the broad case, capped at limit.
    const broad = await timedSearch('4178', 100);
    expect(broad).toHaveLength(100);
    // "4567" also hits the soft-deleted fixtures' number; they stay out.
    const partial = await timedSearch('4567', 100);
    expect(partial).toContain('c-alice');
    expect(partial).toContain('c-bulk-4567');
    expect(partial).not.toContain('c-gone');
    expect(partial).not.toContain('c-deleted');
  });

  it('runs no phone leg under 4 digits', async () => {
    expect(await timedSearch('123')).toEqual([]);
  });

  it('unions a mixed query: name hit and phone hit first', async () => {
    setSystemDefaultCountry('CH');
    const ids = await timedSearch('Alice 4567');
    expect(ids[0]).toBe('c-alice');
    expect(ids.length).toBeGreaterThan(1);
  });

  it('findContactsByPhone answers in under 1 s', async () => {
    setSystemDefaultCountry('CH');
    const started = performance.now();
    const result = await facade.findContactsByPhone('4178', { limit: 50 });
    expect(performance.now() - started).toBeLessThan(LOOKUP_BUDGET_MS);
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(50);
  });
});
