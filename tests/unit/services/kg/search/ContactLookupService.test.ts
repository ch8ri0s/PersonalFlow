// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactLookupService (Story 90.4): the phone leg and the union with the
 * text leg, over in-memory fakes of the repository and the FTS service. The
 * SQL side is covered by ContactPhoneRepository.test.ts and the 10,000
 * contact integration test.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  ContactLookupService,
  type ContactPhoneReads,
  type ContactTextSearch,
} from '../../../../../src/services/kg/search/ContactLookupService';
import type { ContactPhoneRow } from '../../../../../src/repositories/ContactPhoneRepository';
import type { SearchResult } from '../../../../../src/services/kg/SearchService.types';
import {
  _resetSystemDefaultCountryForTest,
  setSystemDefaultCountry,
} from '../../../../../src/services/kg/contacts/phoneNumberUtils';
import { createAgentReadScope } from '../../../../../src/types/kg/agentReadScope';

const CONTACTS: Record<string, string> = {
  'c-alice': 'Alice',
  'c-albert': 'Albert',
  'c-bob': 'bob',
  'c-carol': 'Carol',
};

const PHONES: ContactPhoneRow[] = [
  {
    contact_id: 'c-bob',
    contact_name: 'bob',
    number: '+41791234567',
    country: 'CH',
  },
  {
    contact_id: 'c-alice',
    contact_name: 'Alice',
    number: '+41791234567',
    country: 'CH',
  },
  {
    contact_id: 'c-alice',
    contact_name: 'Alice',
    number: '+41799991234',
    country: 'CH',
  },
  {
    contact_id: 'c-carol',
    contact_name: 'Carol',
    number: '12-34-5678 x9',
    country: null,
  },
  {
    contact_id: 'c-albert',
    contact_name: 'Albert',
    number: null,
    country: null,
  },
];

function entityRow(id: string) {
  return {
    id,
    type: 'Contact',
    name: CONTACTS[id],
    properties: '{}',
  };
}

function textHit(id: string): SearchResult {
  return {
    entity: {
      id,
      type: 'Contact',
      name: CONTACTS[id],
      properties: {},
    } as never,
    score: -1,
  };
}

describe('ContactLookupService', () => {
  let phones: ContactPhoneReads & {
    listContactPhones: ReturnType<typeof vi.fn>;
    findContactsByIds: ReturnType<typeof vi.fn>;
  };
  let textSearch: ContactTextSearch & {
    fullTextSearch: ReturnType<typeof vi.fn>;
  };
  let service: ContactLookupService;

  beforeEach(() => {
    setSystemDefaultCountry('FR');
    phones = {
      listContactPhones: vi.fn(() => PHONES),
      findContactsByIds: vi.fn((ids: readonly string[]) =>
        ids
          .filter((id) => id in CONTACTS)
          .reverse()
          .map(entityRow)
      ),
    };
    textSearch = {
      fullTextSearch: vi.fn(async () => ({ success: true, data: [] })),
    };
    service = new ContactLookupService({ phones, textSearch });
  });

  afterEach(() => {
    _resetSystemDefaultCountryForTest();
  });

  const ids = (results: SearchResult[]) => results.map((r) => r.entity.id);

  describe('findContactsByPhone', () => {
    it('finds every contact whose number contains the query, ordered by name then id', () => {
      const results = service.findContactsByPhone('079 123 45 67', {
        limit: 10,
      });
      expect(ids(results)).toEqual(['c-alice', 'c-bob']);
      expect(results[0].entity).toMatchObject({
        id: 'c-alice',
        type: 'Contact',
        properties: {},
      });
    });

    it('matches a partial number and an unparsed stored number with an extension', () => {
      expect(ids(service.findContactsByPhone('1234', { limit: 10 }))).toEqual([
        'c-alice',
        'c-bob',
        'c-carol',
      ]);
      expect(ids(service.findContactsByPhone('345678', { limit: 10 }))).toEqual(
        ['c-carol']
      );
    });

    it('caps at limit', () => {
      expect(ids(service.findContactsByPhone('1234', { limit: 2 }))).toEqual([
        'c-alice',
        'c-bob',
      ]);
      expect(service.findContactsByPhone('1234', { limit: 0 })).toEqual([]);
    });

    it('reads no phones when the query has fewer than 4 digits', () => {
      expect(service.findContactsByPhone('123', { limit: 10 })).toEqual([]);
      expect(phones.listContactPhones).not.toHaveBeenCalled();
      expect(phones.findContactsByIds).not.toHaveBeenCalled();
    });

    it('reads the query in the default country too', () => {
      phones.listContactPhones.mockReturnValue([
        {
          contact_id: 'c-bob',
          contact_name: 'bob',
          number: '+15551234567',
          country: null,
        },
      ]);
      expect(
        ids(
          service.findContactsByPhone('555 123 4567', {
            limit: 10,
            default_country: 'US',
          })
        )
      ).toEqual(['c-bob']);
    });

    it('passes the agent scope to the repository', () => {
      const scope = createAgentReadScope();
      service.findContactsByPhone('1234', { limit: 10, agent_scope: scope });
      expect(phones.listContactPhones).toHaveBeenCalledWith(scope);
    });

    it('drops ids the repository no longer returns', () => {
      phones.findContactsByIds.mockReturnValue([entityRow('c-bob')]);
      expect(ids(service.findContactsByPhone('1234', { limit: 10 }))).toEqual([
        'c-bob',
      ]);
    });
  });

  describe('searchContacts', () => {
    it('runs only the text leg below 4 digits, with the whole query', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [textHit('c-carol')],
      });
      const results = await service.searchContacts('123', {
        entity_types: ['Contact', 'Company'],
        limit: 50,
      });
      expect(ids(results)).toEqual(['c-carol']);
      expect(textSearch.fullTextSearch).toHaveBeenCalledWith(
        '123',
        ['Contact', 'Company'],
        50,
        undefined
      );
      expect(phones.listContactPhones).not.toHaveBeenCalled();
    });

    it('also sends a digits-only query whole to the text leg', async () => {
      const results = await service.searchContacts('+41 79 123 45 67', {
        limit: 50,
      });
      expect(ids(results)).toEqual(['c-alice', 'c-bob']);
      expect(textSearch.fullTextSearch).toHaveBeenCalledWith(
        '+41 79 123 45 67',
        undefined,
        50,
        undefined
      );
    });

    it('orders a mixed query: both legs, then text in FTS order, then phone-only', async () => {
      // Text leg on "Al" in FTS order: Albert, then Alice. Phone leg on 1234:
      // Alice, bob, Carol.
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [textHit('c-albert'), textHit('c-alice')],
      });
      const scope = createAgentReadScope();
      const results = await service.searchContacts('Al 1234', {
        entity_types: ['Contact'],
        limit: 50,
        agent_scope: scope,
      });
      expect(ids(results)).toEqual(['c-alice', 'c-albert', 'c-bob', 'c-carol']);
      expect(textSearch.fullTextSearch).toHaveBeenCalledWith(
        'Al',
        ['Contact'],
        50,
        scope
      );
      expect(phones.listContactPhones).toHaveBeenCalledWith(scope);
    });

    it('caps the union at limit', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [textHit('c-albert'), textHit('c-alice')],
      });
      expect(
        ids(await service.searchContacts('Al 1234', { limit: 3 }))
      ).toEqual(['c-alice', 'c-albert', 'c-bob']);
      expect(
        ids(await service.searchContacts('Al 1234', { limit: 1 }))
      ).toEqual(['c-alice']);
      expect(phones.findContactsByIds).toHaveBeenCalledTimes(1);
      expect(await service.searchContacts('Al 1234', { limit: 0 })).toEqual([]);
    });

    it('skips the phone leg when Contact is not among the entity types', async () => {
      await service.searchContacts('Acme 1234', {
        entity_types: ['Company'],
        limit: 50,
      });
      expect(phones.listContactPhones).not.toHaveBeenCalled();
      // The digits stay in the text leg: no phone leg would search them.
      expect(textSearch.fullTextSearch).toHaveBeenCalledWith(
        'Acme 1234',
        ['Company'],
        50,
        undefined
      );
    });

    it('throws when the text leg fails', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: false,
        error: 'boom',
      });
      await expect(
        service.searchContacts('Alice', { limit: 50 })
      ).rejects.toThrow('boom');
      textSearch.fullTextSearch.mockResolvedValue({ success: false });
      await expect(
        service.searchContacts('Alice', { limit: 50 })
      ).rejects.toThrow('Contact text search failed');
    });

    it('treats a successful text leg without data as no hits', async () => {
      textSearch.fullTextSearch.mockResolvedValue({ success: true });
      expect(await service.searchContacts('Alice', { limit: 50 })).toEqual([]);
    });
  });
});
