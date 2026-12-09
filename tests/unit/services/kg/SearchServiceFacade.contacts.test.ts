// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.4: the facade's `findContactsByPhone` / `searchContacts` wire
 * ContactLookupService to a real ContactPhoneRepository and the FTS service
 * (LIKE fallback here — no entities_fts table), and wrap the result in a
 * ServiceResult. The 10,000-contact check lives in
 * tests/integration/kg/ContactLookupService.phone.test.ts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { SearchServiceFacade } from '../../../../src/services/kg/SearchServiceFacade';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
} from '../../../helpers/gapRollupTestDb';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../src/services/kg/contacts/phoneNumberUtils';

describe('SearchServiceFacade contact lookup (Story 90.4)', () => {
  let rawDb: Database.Database;
  let facade: SearchServiceFacade;

  beforeEach(() => {
    setSystemDefaultCountry('FR');
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    const access = gapRollupDbAccess(rawDb) as IDatabaseAccess & {
      get: (sql: string, params?: unknown[]) => Promise<unknown>;
    };
    access.get = (sql, params) =>
      Promise.resolve(rawDb.prepare(sql).get(...(params ?? [])));
    facade = new SearchServiceFacade(access);

    const seed = gapRollupSeeder(rawDb);
    seed.entity('c-alice', 'Contact', { name: 'Alice Martin' });
    seed.entity('c-albert', 'Contact', { name: 'Albert Stone' });
    seed.entity('p-alice', 'Phone', {
      properties: { number: '+41791234567', country: 'CH' },
    });
    seed.relation('r-1', 'c-alice', 'p-alice', 'has_phone');
  });

  afterEach(() => {
    rawDb.close();
    _resetSystemDefaultCountryForTest();
  });

  it('findContactsByPhone finds a contact from a national-format number', async () => {
    const result = await facade.findContactsByPhone('079 123 45 67', {
      limit: 10,
    });
    expect(result.success).toBe(true);
    expect(result.data?.map((hit) => hit.entity.id)).toEqual(['c-alice']);
  });

  it('searchContacts unions the text leg and the phone leg', async () => {
    const result = await facade.searchContacts('Albert 4567', {
      entity_types: ['Contact', 'Company'],
      limit: 10,
    });
    expect(result.success).toBe(true);
    expect(result.data?.map((hit) => hit.entity.id)).toEqual([
      'c-albert',
      'c-alice',
    ]);
  });

  it('returns a failed ServiceResult instead of throwing', async () => {
    rawDb.exec('DROP TABLE relations');
    const result = await facade.searchContacts('4567', { limit: 10 });
    expect(result.success).toBe(false);
  });
});
