import { describe, it, expect, vi } from 'vitest';
import { DoubleMetaphone } from 'natural';
import { BlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';
import { NameNormalizer } from '../../../../../../../src/shared/matching/normalize';

function makeMockRepo(): BlockingKeyRepository {
  return {
    upsert: vi.fn(),
    upsertMany: vi.fn(),
    findCurrentContactPropertiesBatch: vi.fn(() => new Map()),
    getByEntity: vi.fn(),
    deleteByEntity: vi.fn(),
    getCandidates: vi.fn().mockReturnValue([]),
    findCurrentContactProperties: vi.fn().mockReturnValue(null),
    findCurrentContactIdsAfter: vi.fn().mockReturnValue(['c2', 'c3']),
    purgeNonCurrentContactKeys: vi.fn().mockReturnValue(4),
  } as unknown as BlockingKeyRepository;
}

describe('BlockingKeyService', () => {
  describe('computeKeys', () => {
    it('returns null for every field when no input is provided', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      expect(service.computeKeys({})).toEqual({
        emailNorm: null,
        phoneE164: null,
        nameDm: null,
        companyDomain: null,
        linkedinUrlNorm: null,
        emailNorms: [],
        phoneE164s: [],
      });
    });

    it('normalizes email via EmailNormalizer (lowercased, alias-stripped)', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({ email: 'John+Work@GMAIL.COM' });
      expect(keys.emailNorm).toBe('john@gmail.com');
    });

    it('normalizes phone to E.164 via PhoneNormalizer', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({ phone: '079 123 45 67' });
      expect(keys.phoneE164).toBe('+41791234567');
    });

    it('computes name_dm as the DoubleMetaphone primary code of the normalized full name', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({
        first_name: 'Jonathan',
        last_name: 'Smith',
      });

      const nameNormalizer = new NameNormalizer();
      const normalizedName = nameNormalizer.normalize('Jonathan Smith');
      const [expectedPrimary] = new DoubleMetaphone().process(normalizedName);

      expect(keys.nameDm).toBe(expectedPrimary);
      expect(keys.nameDm).not.toBeNull();
      expect(typeof keys.nameDm).toBe('string');
    });

    it('prefers `name` over first_name/last_name when both are given', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({
        name: 'Robert',
        first_name: 'Ignored',
        last_name: 'Ignored',
      });

      const nameNormalizer = new NameNormalizer();
      const normalizedName = nameNormalizer.normalize('Robert');
      const [expectedPrimary] = new DoubleMetaphone().process(normalizedName);

      expect(keys.nameDm).toBe(expectedPrimary);
    });

    it('falls back to first/last when name is an empty string (52.3 review)', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({
        name: '',
        first_name: 'Robert',
        last_name: 'Anderson',
      });

      const nameNormalizer = new NameNormalizer();
      const normalizedName = nameNormalizer.normalize('Robert Anderson');
      const [expectedPrimary] = new DoubleMetaphone().process(normalizedName);

      expect(keys.nameDm).toBe(expectedPrimary);
      expect(keys.nameDm).not.toBeNull();
    });

    it('normalizes company via normalizeCompanyName', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({ company: 'Acme Corp.' });
      expect(keys.companyDomain).toBe('acme');
    });

    it('normalizes linkedin_url via normalizeLinkedInUrl', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({
        linkedin_url: 'https://www.linkedin.com/in/jane-doe/',
      });
      expect(keys.linkedinUrlNorm).toBeTruthy();
      expect(typeof keys.linkedinUrlNorm).toBe('string');
    });

    it('treats empty strings the same as missing input (null key)', () => {
      const service = new BlockingKeyService({ repo: makeMockRepo() });
      const keys = service.computeKeys({
        email: '',
        phone: '',
        company: '',
        linkedin_url: '',
        first_name: '',
        last_name: '',
      });
      expect(keys).toEqual({
        emailNorm: null,
        phoneE164: null,
        nameDm: null,
        companyDomain: null,
        linkedinUrlNorm: null,
        emailNorms: [],
        phoneE164s: [],
      });
    });
  });

  describe('computeKeys with the plural emails[]/phones[] creation shape', () => {
    const service = new BlockingKeyService({ repo: makeMockRepo() });

    it('lists every email/phone, normalised and deduplicated, for the child keys (DW-340)', () => {
      const keys = service.computeKeys({
        email: 'Main@Example.com',
        emails: [
          'main@example.com',
          { address: 'work@example.com' },
          { value: '' },
          42,
        ],
        phones: [{ number: '079 123 45 67' }, '+41 79 123 45 67'],
      });

      expect(keys.emailNorm).toBe('main@example.com');
      expect(keys.emailNorms).toEqual(['main@example.com', 'work@example.com']);
      expect(keys.phoneE164s).toEqual(['+41791234567']);
    });

    it('keys the shape contact sync and the manual form send ({ address } / { number } objects)', () => {
      const keys = service.computeKeys({
        first_name: 'Jane',
        last_name: 'Sync',
        emails: [
          { address: 'Jane@Example.com', type: 'other', is_primary: true },
          { address: 'second@example.com', type: 'other', is_primary: false },
        ],
        phones: [
          { number: '079 123 45 67', type: 'mobile', is_primary: true },
          { number: '044 555 66 77', type: 'work', is_primary: false },
        ],
      });
      expect(keys.emailNorm).toBe('jane@example.com');
      expect(keys.phoneE164).toBe('+41791234567');
    });

    it('prefers the primary-flagged element over the first one', () => {
      const keys = service.computeKeys({
        emails: [
          { address: 'first@example.com', is_primary: false },
          { address: 'primary@example.com', is_primary: true },
        ],
        phones: [
          { number: '044 555 66 77', is_primary: false },
          { number: '079 123 45 67', is_primary: true },
        ],
      });
      expect(keys.emailNorm).toBe('primary@example.com');
      expect(keys.phoneE164).toBe('+41791234567');
    });

    it('keys bare-string and { value } elements', () => {
      expect(
        service.computeKeys({
          emails: ['bare@example.com'],
          phones: ['079 123 45 67'],
        })
      ).toMatchObject({
        emailNorm: 'bare@example.com',
        phoneE164: '+41791234567',
      });
      expect(
        service.computeKeys({
          emails: [{ value: 'value@example.com' }],
          phones: [{ value: '079 123 45 67' }],
        })
      ).toMatchObject({
        emailNorm: 'value@example.com',
        phoneE164: '+41791234567',
      });
    });

    it('lets a usable singular email/phone win over the list', () => {
      const keys = service.computeKeys({
        email: 'single@example.com',
        emails: [{ address: 'list@example.com', is_primary: true }],
        phone: '044 555 66 77',
        phones: [{ number: '079 123 45 67', is_primary: true }],
      });
      expect(keys.emailNorm).toBe('single@example.com');
      expect(keys.phoneE164).toBe('+41445556677');
    });

    it('falls back to the list when the singular is an empty string', () => {
      const keys = service.computeKeys({
        email: '',
        emails: [{ address: 'list@example.com' }],
        phone: '',
        phones: [{ number: '079 123 45 67' }],
      });
      expect(keys.emailNorm).toBe('list@example.com');
      expect(keys.phoneE164).toBe('+41791234567');
    });

    it('yields null keys for empty lists', () => {
      const keys = service.computeKeys({ emails: [], phones: [] });
      expect(keys.emailNorm).toBeNull();
      expect(keys.phoneE164).toBeNull();
    });
  });

  describe('upsertForEntity', () => {
    it('computes keys from the plural shape before delegating to repo.upsert', () => {
      const repo = makeMockRepo();
      const service = new BlockingKeyService({ repo });

      service.upsertForEntity('entity-1', {
        emails: [{ address: 'a@b.com', is_primary: true }],
      });

      expect(repo.upsert).toHaveBeenCalledWith(
        'entity-1',
        expect.objectContaining({ emailNorm: 'a@b.com' })
      );
    });

    it('computes keys and delegates to repo.upsert', () => {
      const repo = makeMockRepo();
      const service = new BlockingKeyService({ repo });

      service.upsertForEntity('entity-1', { email: 'a@b.com' });

      expect(repo.upsert).toHaveBeenCalledTimes(1);
      expect(repo.upsert).toHaveBeenCalledWith(
        'entity-1',
        expect.objectContaining({ emailNorm: 'a@b.com' })
      );
    });
  });

  describe('getCandidates', () => {
    it('computes keys and delegates to repo.getCandidates', () => {
      const repo = makeMockRepo();
      (repo.getCandidates as any).mockReturnValue(['entity-2']);
      const service = new BlockingKeyService({ repo });

      const result = service.getCandidates('entity-1', { email: 'a@b.com' });

      expect(repo.getCandidates).toHaveBeenCalledWith(
        'entity-1',
        expect.objectContaining({ emailNorm: 'a@b.com' })
      );
      expect(result).toEqual(['entity-2']);
    });
  });

  describe('loadStoredFieldsBatch (DW-300)', () => {
    it('applies the stored-state precedence per contact with one read per source', () => {
      const repo = makeMockRepo();
      vi.mocked(repo.findCurrentContactPropertiesBatch).mockImplementation(
        () =>
          new Map<string, string | null>([
            ['c1', JSON.stringify({ email: 'props1@y.ch' })],
            ['c2', null],
            ['c3', JSON.stringify({ email: 'props3@y.ch' })],
          ])
      );
      const contactRelationRepo = {
        findHydrationRowsForContacts: vi.fn(() => [
          {
            contact_id: 'c1',
            entity_id: 'e1',
            relation_type: 'has_email',
            relation_properties: '{"is_primary":true}',
            entity_name: 'entity1@y.ch',
            entity_properties: '{"address":"entity1@y.ch"}',
          },
          {
            contact_id: 'c2',
            entity_id: 'p2',
            relation_type: 'has_phone',
            relation_properties: '{}',
            entity_name: '079 123 45 67',
            entity_properties: null,
          },
        ]),
      };
      const sourceRecordRepo = {
        getLiveByEntity: vi.fn(),
        getLiveByEntities: vi.fn(() => [
          { entityId: 'c2', payload: { email: 'src2@y.ch' } },
        ]),
      };
      const service = new BlockingKeyService({
        repo,
        contactRelationRepo,
        sourceRecordRepo: sourceRecordRepo as any,
      });

      const fields = service.loadStoredFieldsBatch([
        'c1',
        'c2',
        'c1',
        'gone',
        'c3',
      ]);

      expect(repo.findCurrentContactPropertiesBatch).toHaveBeenCalledWith([
        'c1',
        'c2',
        'gone',
        'c3',
      ]);
      expect(
        contactRelationRepo.findHydrationRowsForContacts
      ).toHaveBeenCalledTimes(1);
      expect(sourceRecordRepo.getLiveByEntities).toHaveBeenCalledWith([
        'c1',
        'c2',
        'c3',
      ]);
      expect(sourceRecordRepo.getLiveByEntity).not.toHaveBeenCalled();
      expect([...fields.keys()]).toEqual(['c1', 'c2', 'c3']);
      expect(fields.get('c1')!.email).toBe('entity1@y.ch');
      expect(fields.get('c2')).toMatchObject({
        email: 'src2@y.ch',
        phone: '079 123 45 67',
      });
      expect(fields.get('c3')!.email).toBe('props3@y.ch');
    });

    it('reads nothing else when no id is a current contact', () => {
      const repo = makeMockRepo();
      const contactRelationRepo = { findHydrationRowsForContacts: vi.fn() };
      const service = new BlockingKeyService({ repo, contactRelationRepo });

      expect(service.loadStoredFieldsBatch(['gone']).size).toBe(0);
      expect(
        contactRelationRepo.findHydrationRowsForContacts
      ).not.toHaveBeenCalled();
    });
  });

  describe('recomputeForEntities (DW-345)', () => {
    it('reads the page once and writes every current contact plus the removals in one repository call', () => {
      const repo = makeMockRepo();
      vi.mocked(repo.findCurrentContactPropertiesBatch).mockImplementation(
        () =>
          new Map<string, string | null>([
            ['c1', JSON.stringify({ email: 'A@y.ch', first_name: 'Ann' })],
            ['c2', null],
          ])
      );
      const service = new BlockingKeyService({ repo });

      const result = service.recomputeForEntities(['c1', 'gone', 'c2', 'c1']);

      expect(result).toEqual({ rekeyed: ['c1', 'c2'], removed: ['gone'] });
      expect(repo.findCurrentContactPropertiesBatch).toHaveBeenCalledTimes(1);
      expect(repo.upsertMany).toHaveBeenCalledWith(
        [
          {
            entityId: 'c1',
            keys: service.computeKeys({ email: 'A@y.ch', first_name: 'Ann' }),
          },
          { entityId: 'c2', keys: service.computeKeys({}) },
        ],
        ['gone']
      );
      expect(repo.upsert).not.toHaveBeenCalled();
      expect(repo.deleteByEntity).not.toHaveBeenCalled();
    });

    it('touches nothing for no ids', () => {
      const repo = makeMockRepo();
      const service = new BlockingKeyService({ repo });

      expect(service.recomputeForEntities([])).toEqual({
        rekeyed: [],
        removed: [],
      });
      expect(repo.findCurrentContactPropertiesBatch).not.toHaveBeenCalled();
      expect(repo.upsertMany).not.toHaveBeenCalled();
    });
  });

  describe('listCurrentContactIds (DW-299)', () => {
    it('delegates one keyset page to the repository', () => {
      const repo = makeMockRepo();
      const service = new BlockingKeyService({ repo });

      expect(service.listCurrentContactIds('c1', 2)).toEqual(['c2', 'c3']);
      expect(repo.findCurrentContactIdsAfter).toHaveBeenCalledWith('c1', 2);
    });

    it('delegates the stale-row purge to the repository', () => {
      const repo = makeMockRepo();

      expect(
        new BlockingKeyService({ repo }).purgeNonCurrentContactKeys()
      ).toBe(4);
    });
  });

  describe('removeForEntity (DW-301)', () => {
    it("deletes the contact's key row through the repository", () => {
      const repo = makeMockRepo();
      const service = new BlockingKeyService({ repo });

      service.removeForEntity('merged-loser');

      expect(repo.deleteByEntity).toHaveBeenCalledWith('merged-loser');
    });
  });

  describe('recomputeForEntity (DW-282)', () => {
    type Row = {
      relation_type: string;
      relation_properties: string | null;
      entity_name: string | null;
      entity_properties: string | null;
      relation_created_at?: string | null;
    };

    function setup(options: {
      properties?: Record<string, unknown> | null;
      missing?: boolean;
      relations?: Row[];
      sourcePayloads?: unknown[];
    }) {
      const repo = makeMockRepo();
      (repo.findCurrentContactProperties as any).mockReturnValue(
        options.missing
          ? null
          : {
              properties:
                options.properties === null
                  ? null
                  : JSON.stringify(options.properties ?? {}),
            }
      );
      const contactRelationRepo = {
        findHydrationRowsForContacts: vi.fn(() =>
          (options.relations ?? []).map((row) => ({
            contact_id: 'c1',
            entity_id: 'x',
            ...row,
          }))
        ),
      };
      const sourceRecordRepo = {
        getLiveByEntity: vi.fn(() =>
          (options.sourcePayloads ?? []).map((payload) => ({ payload }))
        ),
      };
      const service = new BlockingKeyService({
        repo,
        contactRelationRepo,
        sourceRecordRepo: sourceRecordRepo as any,
      });
      const upserted = () => (repo.upsert as any).mock.calls[0]?.[1];
      return { service, repo, contactRelationRepo, upserted };
    }

    const emailRow = (address: string, isPrimary = false): Row => ({
      relation_type: 'has_email',
      relation_properties: JSON.stringify({ is_primary: isPrimary }),
      entity_name: address,
      entity_properties: JSON.stringify({ address }),
    });
    const phoneRow = (number: string): Row => ({
      relation_type: 'has_phone',
      relation_properties: '{}',
      entity_name: number,
      entity_properties: JSON.stringify({ number }),
    });

    it('keys an email added through an Email entity (edit adds email)', () => {
      const { service, upserted } = setup({
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
        relations: [emailRow('x@y.ch')],
      });

      expect(service.recomputeForEntity('c1')).toBe(true);
      expect(upserted().emailNorm).toBe('x@y.ch');
      expect(upserted().nameDm).not.toBeNull();
    });

    it('keys the current phone after an edit replaced it', () => {
      const { service, upserted } = setup({
        properties: { first_name: 'Ada' },
        relations: [phoneRow('+41 79 222 33 44')],
      });

      service.recomputeForEntity('c1');

      expect(upserted().phoneE164).toBe('+41792223344');
    });

    it('prefers the primary-flagged Email entity', () => {
      const { service, upserted } = setup({
        properties: {},
        relations: [emailRow('second@y.ch'), emailRow('main@y.ch', true)],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('main@y.ch');
    });

    it('the only Email entity wins over properties and source records (DW-298)', () => {
      const { service, upserted } = setup({
        properties: { email: 'props@y.ch', phone: '+41 79 111 22 33' },
        relations: [emailRow('rel@y.ch')],
        sourcePayloads: [{ email: 'src@y.ch' }],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('rel@y.ch');
      // No Phone entity: the properties phone still wins over the source.
      expect(upserted().phoneE164).toBe('+41791112233');
    });

    it('the primary Email entity wins over properties after update_emails (DW-298)', () => {
      const { service, upserted } = setup({
        properties: { email: 'old@y.ch' },
        relations: [emailRow('other@y.ch'), emailRow('new@y.ch', true)],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('new@y.ch');
    });

    it('several primary Email entities: the oldest relation wins, whatever the read order', () => {
      const primary = (address: string, createdAt: string): Row => ({
        ...emailRow(address, true),
        relation_created_at: createdAt,
      });
      // Hydration reads newest first: the merge loser's newer primary first.
      const { service, upserted } = setup({
        properties: {},
        relations: [
          primary('loser@y.ch', '2026-11-20 10:00:00'),
          primary('own@y.ch', '2026-01-01 10:00:00'),
        ],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('own@y.ch');
    });

    it('several primary Email entities created at the same time: the lowest address wins', () => {
      const at = '2026-01-01 10:00:00';
      for (const order of [
        ['b@y.ch', 'a@y.ch'],
        ['a@y.ch', 'b@y.ch'],
      ]) {
        const { service, upserted } = setup({
          properties: {},
          relations: order.map((address) => ({
            ...emailRow(address, true),
            relation_created_at: at,
          })),
        });

        service.recomputeForEntity('c1');

        expect(upserted().emailNorm).toBe('a@y.ch');
      }
    });

    it('properties win over several unflagged Email entities', () => {
      const { service, upserted } = setup({
        properties: { email: 'props@y.ch' },
        relations: [emailRow('one@y.ch'), emailRow('two@y.ch')],
        sourcePayloads: [{ email: 'src@y.ch' }],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('props@y.ch');
    });

    it('source records win over several unflagged Email entities when properties are empty', () => {
      const { service, upserted } = setup({
        properties: {},
        relations: [emailRow('one@y.ch'), emailRow('two@y.ch')],
        sourcePayloads: [{ email: 'src@y.ch' }],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('src@y.ch');
    });

    it('falls back to the first of several unflagged Email entities last', () => {
      const { service, upserted } = setup({
        properties: {},
        relations: [emailRow('one@y.ch'), emailRow('two@y.ch')],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('one@y.ch');
    });

    it('treats two Email entities with the same address as the only one', () => {
      const { service, upserted } = setup({
        properties: { email: 'props@y.ch' },
        relations: [emailRow('Same@Y.ch'), emailRow('same@y.ch')],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('same@y.ch');
    });

    it('falls back to the source-record methods (Apple engine contact)', () => {
      const { service, upserted } = setup({
        properties: { first_name: 'Ada', last_name: 'Lovelace' },
        sourcePayloads: [
          {
            methods: [
              { method_type: 'phone', value: '079 123 45 67' },
              { method_type: 'email', value: 'apple@y.ch' },
            ],
          },
        ],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('apple@y.ch');
      expect(upserted().phoneE164).toBe('+41791234567');
    });

    it('reads the creation shape of a source-record payload', () => {
      const { service, upserted } = setup({
        properties: {},
        sourcePayloads: [
          null,
          { emails: [{ address: 'form@y.ch' }], phone: '079 123 45 67' },
        ],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('form@y.ch');
      expect(upserted().phoneE164).toBe('+41791234567');
    });

    it('recomputes the same keys when only a title changed', () => {
      const { service, repo } = setup({
        properties: { first_name: 'Ada', email: 'a@y.ch', title: 'CTO' },
      });

      service.recomputeForEntity('c1');
      service.recomputeForEntity('c1');

      const calls = (repo.upsert as any).mock.calls;
      expect(calls[0][1]).toEqual(calls[1][1]);
      expect(calls[0][1].emailNorm).toBe('a@y.ch');
    });

    it('skips a missing or non-current contact without writing', () => {
      const { service, repo } = setup({ missing: true });

      expect(service.recomputeForEntity('gone')).toBe(false);
      expect(repo.upsert).not.toHaveBeenCalled();
    });

    it('handles a contact with null properties', () => {
      const { service, upserted } = setup({
        properties: null,
        relations: [emailRow('x@y.ch')],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('x@y.ch');
    });

    it('works without the optional relation/source-record repos', () => {
      const repo = makeMockRepo();
      (repo.findCurrentContactProperties as any).mockReturnValue({
        properties: JSON.stringify({ emails: [{ address: 'p@y.ch' }] }),
      });
      const service = new BlockingKeyService({ repo });

      service.recomputeForEntity('c1');

      expect(repo.upsert).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ emailNorm: 'p@y.ch', phoneE164: null })
      );
    });

    it('keys every email/phone of properties, entities and live sources as child keys (DW-340)', () => {
      const { service, upserted } = setup({
        properties: {
          email: 'A@y.ch',
          emails: [{ address: 'list@y.ch' }],
          phone: '079 111 22 33',
        },
        relations: [emailRow('b@y.ch', true), phoneRow('+41 79 222 33 44')],
        sourcePayloads: [
          { methods: [{ method_type: 'email', value: 'src@y.ch' }] },
        ],
      });

      service.recomputeForEntity('c1');

      expect(upserted().emailNorm).toBe('b@y.ch');
      expect([...upserted().emailNorms].sort()).toEqual([
        'a@y.ch',
        'b@y.ch',
        'list@y.ch',
        'src@y.ch',
      ]);
      expect(upserted().phoneE164).toBe('+41792223344');
      expect([...upserted().phoneE164s].sort()).toEqual([
        '+41791112233',
        '+41792223344',
      ]);
    });

    it('reads relations even when properties already carry email and phone (DW-298)', () => {
      const { service, contactRelationRepo, upserted } = setup({
        properties: { email: 'a@y.ch', phone: '079 123 45 67' },
        relations: [phoneRow('+41 79 999 88 77')],
      });

      service.recomputeForEntity('c1');

      expect(
        contactRelationRepo.findHydrationRowsForContacts
      ).toHaveBeenCalledWith(['c1'], ['has_email', 'has_phone']);
      expect(upserted().emailNorm).toBe('a@y.ch');
      expect(upserted().phoneE164).toBe('+41799998877');
    });
  });
});
