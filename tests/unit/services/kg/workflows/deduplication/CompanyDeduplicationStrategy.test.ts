import { describe, it, expect, beforeEach } from 'vitest';
import { CompanyDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../src/services/kg/workflows/deduplication/config/DeduplicationConfig';

describe('CompanyDeduplicationStrategy - TDD', () => {
  let strategy: CompanyDeduplicationStrategy;

  beforeEach(() => {
    strategy = new CompanyDeduplicationStrategy();
  });

  describe('Strategy metadata', () => {
    it('should have correct entity type', () => {
      expect(strategy.entityType).toBe('Company');
    });
  });

  describe('normalizeEntity', () => {
    it('should normalize company with all fields', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Corporation',
        properties: {
          name: 'Acme Corporation',
          domain: 'https://www.acme.com',
          website: 'https://www.acme.com/about',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.id).toBe('company-1');
      expect(normalized.type).toBe('Company');
      expect(normalized.normalizedFields).toMatchObject({
        name: 'acme',
        domain: 'acme.com',
        website: 'acme.com',
      });
      expect(normalized.originalEntity).toBe(company);
    });

    it('should handle missing optional fields', () => {
      const company: Entity = {
        id: 'company-2',
        type: 'Company',
        name: 'Basic Inc',
        properties: {
          name: 'Basic Inc',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields.name).toBe('basic');
      expect(normalized.normalizedFields.domain).toBeUndefined();
      expect(normalized.normalizedFields.website).toBeUndefined();
    });

    it('should include original entity reference', () => {
      const company: Entity = {
        id: 'company-3',
        type: 'Company',
        name: 'Test LLC',
        properties: {
          name: 'Test LLC',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.originalEntity).toBe(company);
    });

    it('should normalize company name to lowercase and strip suffixes', () => {
      const company: Entity = {
        id: 'company-4',
        type: 'Company',
        name: 'Apple Inc.',
        properties: {
          name: 'Apple Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields.name).toBe('apple');
    });

    it('should normalize domain', () => {
      const company: Entity = {
        id: 'company-5',
        type: 'Company',
        name: 'Microsoft',
        properties: {
          name: 'Microsoft',
          domain: 'https://www.microsoft.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields.domain).toBe('microsoft.com');
    });

    it('should normalize website URL', () => {
      const company: Entity = {
        id: 'company-6',
        type: 'Company',
        name: 'Google',
        properties: {
          name: 'Google',
          website: 'https://www.google.com/about',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields.website).toBe('google.com');
    });
  });

  describe('getBlockingKeys', () => {
    it('should generate domain blocking key', () => {
      const company: Entity = {
        id: 'company-7',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          name: 'Acme Corp',
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(company);

      expect(keys).toContain('domain:acme.com');
    });

    it('should generate domain TLD blocking key', () => {
      const company: Entity = {
        id: 'company-8',
        type: 'Company',
        name: 'Tech Inc',
        properties: {
          name: 'Tech Inc',
          domain: 'tech.io',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(company);

      expect(keys).toContain('domain_tld:io');
    });

    it('should generate company name initial blocking key', () => {
      const company: Entity = {
        id: 'company-9',
        type: 'Company',
        name: 'Zephyr LLC',
        properties: {
          name: 'Zephyr LLC',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(company);

      expect(keys).toContain('name_initial:z');
    });

    it('should generate multiple blocking keys when all fields present', () => {
      const company: Entity = {
        id: 'company-10',
        type: 'Company',
        name: 'Beta Corp',
        properties: {
          name: 'Beta Corp',
          domain: 'beta.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(company);

      expect(keys).toContain('domain:beta.com');
      expect(keys).toContain('domain_tld:com');
      expect(keys).toContain('name_initial:b');
      expect(keys.length).toBe(3);
    });

    it('should handle company with no blocking-eligible fields', () => {
      const company: Entity = {
        id: 'company-11',
        type: 'Company',
        name: '',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(company);

      expect(keys).toEqual([]);
    });
  });

  describe('getFieldWeights', () => {
    it('should return correct field weights', () => {
      const weights = strategy.getFieldWeights();

      // Default weights derived from DEFAULT_DEDUP_CONFIG.companyWeights, renormalized
      const configDomain = DEFAULT_DEDUP_CONFIG.companyWeights.domain;
      const configName = DEFAULT_DEDUP_CONFIG.companyWeights.name;
      const total = configDomain + configName;
      expect(weights.domain).toBeCloseTo(configDomain / total, 5);
      expect(weights.name).toBeCloseTo(configName / total, 5);
    });

    it('should have weights that sum to 1.0', () => {
      const weights = strategy.getFieldWeights();
      const sum = Object.values(weights).reduce((a, b) => a + b, 0);

      expect(sum).toBeCloseTo(1.0, 5);
    });
  });

  describe('calculateSimilarity', () => {
    it('should detect exact domain match', () => {
      const company1: Entity = {
        id: 'company-12',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-13',
        type: 'Company',
        name: 'Acme Corporation',
        properties: {
          name: 'Acme Corporation',
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.fieldScores.domain).toBe(1.0);
      expect(similarity.overall).toBeGreaterThanOrEqual(0.9);
    });

    it('should use fuzzy matching for company names', () => {
      const company1: Entity = {
        id: 'company-14',
        type: 'Company',
        name: 'International Business Machines',
        properties: {
          name: 'International Business Machines',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-15',
        type: 'Company',
        name: 'International Business Machines Corporation',
        properties: {
          name: 'International Business Machines Corporation',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.fieldScores.name).toBeGreaterThan(0.85);
    });

    it('should handle missing fields gracefully', () => {
      const company1: Entity = {
        id: 'company-16',
        type: 'Company',
        name: 'Alpha Corp',
        properties: {
          name: 'Alpha Corp',
          domain: 'alpha.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-17',
        type: 'Company',
        name: 'Alpha Corp',
        properties: {
          name: 'Alpha Corp',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.overall).toBeGreaterThan(0);
      expect(similarity.fieldScores.name).toBe(1.0);
      // Domain should be undefined (not 0) since company2 doesn't have it
      expect(similarity.fieldScores.domain).toBeUndefined();
    });

    it('should calculate weighted overall score', () => {
      const company1: Entity = {
        id: 'company-18',
        type: 'Company',
        name: 'Beta Inc.',
        properties: {
          name: 'Beta Inc.',
          domain: 'beta.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-19',
        type: 'Company',
        name: 'Beta Corporation',
        properties: {
          name: 'Beta Corporation',
          domain: 'beta.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      // Domain match (1.0 * 0.5) + High name similarity (~0.95 * 0.4) + No website (0 * 0.1)
      expect(similarity.overall).toBeGreaterThan(0.7);
      expect(similarity.overall).toBeLessThanOrEqual(1.0);
    });

    it('should return 0 similarity for completely different companies', () => {
      const company1: Entity = {
        id: 'company-20',
        type: 'Company',
        name: 'Apple Inc.',
        properties: {
          name: 'Apple Inc.',
          domain: 'apple.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-21',
        type: 'Company',
        name: 'Microsoft Corp',
        properties: {
          name: 'Microsoft Corp',
          domain: 'microsoft.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.overall).toBeLessThan(0.3);
    });

    it('should be case-insensitive for domain comparison', () => {
      const company1: Entity = {
        id: 'company-22',
        type: 'Company',
        name: 'Gamma',
        properties: {
          name: 'Gamma',
          domain: 'GAMMA.COM',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-23',
        type: 'Company',
        name: 'Gamma',
        properties: {
          name: 'Gamma',
          domain: 'gamma.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.fieldScores.domain).toBe(1.0);
    });

    it('should normalize domains before comparison', () => {
      const company1: Entity = {
        id: 'company-24',
        type: 'Company',
        name: 'Delta',
        properties: {
          name: 'Delta',
          domain: 'https://www.delta.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-25',
        type: 'Company',
        name: 'Delta',
        properties: {
          name: 'Delta',
          domain: 'delta.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.fieldScores.domain).toBe(1.0);
    });

    it('should include field scores in result', () => {
      const company1: Entity = {
        id: 'company-26',
        type: 'Company',
        name: 'Epsilon LLC',
        properties: {
          name: 'Epsilon LLC',
          domain: 'epsilon.io',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-27',
        type: 'Company',
        name: 'Epsilon Ltd',
        properties: {
          name: 'Epsilon Ltd',
          domain: 'epsilon.io',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      expect(similarity.fieldScores).toBeDefined();
      expect(similarity.fieldScores.domain).toBeDefined();
      expect(similarity.fieldScores.name).toBeDefined();
    });
  });

  describe('Token-based company name matching', () => {
    it('should match reordered company names with high score', () => {
      const company1: Entity = {
        id: 'company-token-1',
        type: 'Company',
        name: 'Swiss Federal Railways',
        properties: { name: 'Swiss Federal Railways' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-token-2',
        type: 'Company',
        name: 'Federal Railways Swiss',
        properties: { name: 'Federal Railways Swiss' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      // token_set_ratio should give 1.0 for reordered identical tokens
      expect(similarity.fieldScores.name).toBe(1.0);
    });

    it('should match company name subsets with high score', () => {
      const company1: Entity = {
        id: 'company-token-3',
        type: 'Company',
        name: 'Acme Technologies',
        properties: { name: 'Acme Technologies' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-token-4',
        type: 'Company',
        name: 'Acme Technologies International',
        properties: { name: 'Acme Technologies International' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      // token_set_ratio handles subset matching well (all tokens from shorter present in longer)
      expect(similarity.fieldScores.name).toBeGreaterThan(0.9);
    });

    it('should handle "and" vs "&" as similar company names', () => {
      const company1: Entity = {
        id: 'company-token-5',
        type: 'Company',
        name: 'Johnson & Johnson',
        properties: { name: 'Johnson & Johnson' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'company-token-6',
        type: 'Company',
        name: 'Johnson and Johnson',
        properties: { name: 'Johnson and Johnson' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(company1, company2);

      // token_set_ratio: common tokens "johnson" appear in both → high score
      expect(similarity.fieldScores.name).toBeGreaterThan(0.8);
    });
  });

  describe('Configurable weights from DeduplicationConfig', () => {
    it('should accept custom field weights via constructor', () => {
      const customWeights = { domain: 0.6, name: 0.3, website: 0.1 };
      const customStrategy = new CompanyDeduplicationStrategy(customWeights);

      expect(customStrategy.getFieldWeights()).toMatchObject(customWeights);
    });

    it('should use DEFAULT_DEDUP_CONFIG company weights when none provided', () => {
      const defaultStrategy = new CompanyDeduplicationStrategy();
      const weights = defaultStrategy.getFieldWeights();

      // Default weights are derived from config and renormalized to sum to 1.0
      const configDomain = DEFAULT_DEDUP_CONFIG.companyWeights.domain;
      const configName = DEFAULT_DEDUP_CONFIG.companyWeights.name;
      const total = configDomain + configName;

      expect(weights.domain).toBeCloseTo(configDomain / total, 5);
      expect(weights.name).toBeCloseTo(configName / total, 5);
    });

    it('should apply custom weights to scoring', () => {
      // Strategy with name=0.9, domain=0.1 (heavily name-weighted)
      const nameHeavy = new CompanyDeduplicationStrategy({
        name: 0.9,
        domain: 0.1,
      });

      // Strategy with name=0.1, domain=0.9 (heavily domain-weighted)
      const domainHeavy = new CompanyDeduplicationStrategy({
        name: 0.1,
        domain: 0.9,
      });

      const company1: Entity = {
        id: 'c-w1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: { name: 'Acme Inc.', domain: 'acme.com' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'c-w2',
        type: 'Company',
        name: 'Completely Different',
        properties: { name: 'Completely Different', domain: 'acme.com' },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const nameHeavyScore = nameHeavy.calculateSimilarity(company1, company2);
      const domainHeavyScore = domainHeavy.calculateSimilarity(
        company1,
        company2
      );

      // Same domain but different name:
      // domain-heavy should score much higher than name-heavy
      expect(domainHeavyScore.overall).toBeGreaterThan(
        nameHeavyScore.overall + 0.1
      );
    });
  });

  describe('Edge cases', () => {
    it('should handle null properties gracefully', () => {
      const company: Entity = {
        id: 'company-28',
        type: 'Company',
        name: 'Null Properties',
        properties: null as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields).toBeDefined();
      expect(Object.keys(normalized.normalizedFields).length).toBe(0);
    });

    it('should handle undefined properties gracefully', () => {
      const company: Entity = {
        id: 'company-29',
        type: 'Company',
        name: 'Undefined Properties',
        properties: undefined as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields).toBeDefined();
      expect(Object.keys(normalized.normalizedFields).length).toBe(0);
    });

    it('should handle empty string fields', () => {
      const company: Entity = {
        id: 'company-30',
        type: 'Company',
        name: '',
        properties: {
          name: '',
          domain: '',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(company);

      expect(normalized.normalizedFields.name).toBe('');
      expect(normalized.normalizedFields.domain).toBe('');
    });
  });
});
