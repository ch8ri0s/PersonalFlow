// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactLookupService (Stories 90.4, 90.3): the phone leg, the email leg and
 * the union with the text leg, over in-memory fakes of the repositories and
 * the FTS service. The SQL side is covered by ContactPhoneRepository.test.ts,
 * ContactEmailRepository.test.ts and the 10,000-contact integration tests.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  ContactLookupService,
  type ContactEmailReads,
  type ContactPhoneReads,
  type ContactTextSearch,
} from '../../../../../src/services/kg/search/ContactLookupService';
import type { ContactPhoneRow } from '../../../../../src/repositories/ContactPhoneRepository';
import type { ContactEmailRow } from '../../../../../src/repositories/ContactEmailRepository';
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

const EMAILS: ContactEmailRow[] = [
  {
    contact_id: 'c-carol',
    contact_name: 'Carol',
    address: 'Carol.Zoé@Example.org',
  },
  { contact_id: 'c-bob', contact_name: 'bob', address: 'bob@gmail.com' },
  { contact_id: 'c-alice', contact_name: 'Alice', address: 'alice@gmail.com' },
  { contact_id: 'c-alice', contact_name: 'Alice', address: 'a@gmail.com' },
  { contact_id: 'c-albert', contact_name: 'Albert', address: null },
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
  let emails: ContactEmailReads & {
    listContactEmails: ReturnType<typeof vi.fn>;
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
    emails = { listContactEmails: vi.fn(() => EMAILS) };
    textSearch = {
      fullTextSearch: vi.fn(async () => ({ success: true, data: [] })),
    };
    service = new ContactLookupService({ phones, emails, textSearch });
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
      expect(await service.searchContacts('Xavier', { limit: 50 })).toEqual([]);
    });

    describe('email leg (Story 90.3)', () => {
      it('finds contacts by part of an address, any case or accent, by name', async () => {
        expect(
          ids(await service.searchContacts('@GMAIL.COM', { limit: 50 }))
        ).toEqual(['c-alice', 'c-bob']);
        expect(
          ids(await service.searchContacts('carol.zoe@', { limit: 50 }))
        ).toEqual(['c-carol']);
      });

      it('appends email-only matches after the FTS hits, without duplicates', async () => {
        textSearch.fullTextSearch.mockResolvedValue({
          success: true,
          data: [textHit('c-bob'), textHit('c-carol')],
        });
        const results = await service.searchContacts('gmail', { limit: 50 });
        expect(ids(results)).toEqual(['c-bob', 'c-carol', 'c-alice']);
        // The FTS hit object is kept; only the email-only contact is loaded.
        expect(results[0].score).toBe(-1);
        expect(phones.findContactsByIds).toHaveBeenCalledWith(['c-alice']);
      });

      it('caps email matches at limit and loads only what is shown', async () => {
        const results = await service.searchContacts('gmail.com', {
          limit: 1,
        });
        expect(ids(results)).toEqual(['c-alice']);
        expect(phones.findContactsByIds).toHaveBeenCalledWith(['c-alice']);
      });

      it('puts a contact matched by email and phone first', async () => {
        const results = await service.searchContacts('bob@ 1234', {
          limit: 50,
        });
        expect(ids(results)).toEqual(['c-bob', 'c-alice', 'c-carol']);
      });

      it('reads no addresses for several words or a short token', async () => {
        await service.searchContacts('al', { limit: 50 });
        await service.searchContacts('zoe lef', { limit: 50 });
        expect(emails.listContactEmails).not.toHaveBeenCalled();
      });

      it('skips the email leg when Contact is not among the entity types', async () => {
        await service.searchContacts('acme.com', {
          entity_types: ['Company'],
          limit: 50,
        });
        expect(emails.listContactEmails).not.toHaveBeenCalled();
      });

      it('passes the agent scope to the repository', async () => {
        const scope = createAgentReadScope();
        await service.searchContacts('gmail', {
          limit: 50,
          agent_scope: scope,
        });
        expect(emails.listContactEmails).toHaveBeenCalledWith(scope);
      });
    });
  });

  describe('kinds the caller may not match (Story 90.6)', () => {
    it('match_phones false: a phone-only query never reaches FTS or the phone leg', async () => {
      expect(
        await service.searchContacts('+41 79 123 45 67', {
          limit: 50,
          match_phones: false,
        })
      ).toEqual([]);
      expect(phones.listContactPhones).not.toHaveBeenCalled();
      expect(textSearch.fullTextSearch).not.toHaveBeenCalled();
    });

    it('match_phones false: a text hit resting only on a stored phone is dropped', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'c-bob',
              type: 'Contact',
              name: 'bob',
              properties: { mobile: '+41 79 123 45 67' },
            },
          },
          {
            entity: {
              id: 'c-carol',
              type: 'Contact',
              name: 'Carol',
              properties: { notes: 'bob +41 79 123 45 67' },
            },
          },
        ],
      });
      const results = await service.searchContacts('bob', {
        limit: 50,
        match_phones: false,
      });
      expect(ids(results)).toEqual(['c-bob']);
      expect(phones.listContactPhones).not.toHaveBeenCalled();
    });

    it('match_phones false on a mixed query: the text part only', async () => {
      await service.searchContacts('Al 1234', {
        limit: 50,
        match_phones: false,
      });
      expect(phones.listContactPhones).not.toHaveBeenCalled();
      expect(textSearch.fullTextSearch).toHaveBeenCalledWith(
        'Al',
        undefined,
        50,
        undefined
      );
    });

    it('match_emails false: no email leg; a text hit resting only on a stored email is dropped', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'c-alice',
              type: 'Contact',
              name: 'Alice',
              properties: { work_email: 'alice@example.com' },
            },
          },
          {
            entity: {
              id: 'c-carol',
              type: 'Contact',
              name: 'Carol Example',
              properties: { website: 'example.com' },
            },
          },
        ],
      });
      const results = await service.searchContacts('example.com', {
        limit: 50,
        match_emails: false,
      });
      expect(ids(results)).toEqual(['c-carol']);
      expect(emails.listContactEmails).not.toHaveBeenCalled();
    });

    it('keeps every text hit when the caller sees every kind', async () => {
      textSearch.fullTextSearch.mockResolvedValue({
        success: true,
        data: [
          {
            entity: {
              id: 'c-alice',
              type: 'Contact',
              name: 'Alice',
              properties: { email: 'alice@example.com' },
            },
          },
        ],
      });
      const results = await service.searchContacts('example.com', {
        limit: 50,
        match_emails: true,
        match_phones: true,
      });
      expect(ids(results)).toEqual(['c-alice']);
    });

    it('match_emails false still runs names and phones', async () => {
      const results = await service.searchContacts('1234', {
        limit: 50,
        match_emails: false,
      });
      expect(ids(results)).toEqual(['c-alice', 'c-bob', 'c-carol']);
      expect(emails.listContactEmails).not.toHaveBeenCalled();
    });
  });
});
