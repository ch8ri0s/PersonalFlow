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

  describe('upsertForEntity', () => {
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
