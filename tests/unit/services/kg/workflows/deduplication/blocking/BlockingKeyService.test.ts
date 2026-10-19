import { describe, it, expect, vi } from 'vitest';
import { DoubleMetaphone } from 'natural';
import { BlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';
import { NameNormalizer } from '../../../../../../../src/shared/matching/normalize';

function makeMockRepo(): BlockingKeyRepository {
  return {
    upsert: vi.fn(),
    getByEntity: vi.fn(),
    deleteByEntity: vi.fn(),
    getCandidates: vi.fn().mockReturnValue([]),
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
      });
    });
  });

  describe('computeKeys with the plural emails[]/phones[] creation shape', () => {
    const service = new BlockingKeyService({ repo: makeMockRepo() });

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
});
