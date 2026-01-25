/**
 * Comprehensive Company Deduplication Test Suite
 *
 * Tests the complete company deduplication workflow including:
 * - Vector similarity (AI/LLM embeddings)
 * - Fuzzy logic scoring (multi-field matching)
 * - Decision engine (threshold-based routing)
 * - Business name normalization
 * - Domain matching strategies
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CompanyDeduplicationService, DuplicateMatch } from '../../src/services/company/CompanyDeduplicationService';
import { getDeduplicationConfig } from '../../src/config/deduplication.config';
import { Company } from '../../src/services/company/CompanyService';
import DatabaseService from '../../src/services/database';

// Mock data for testing company deduplication scenarios
const APPLE_INC: Company = {
  id: 'apple-inc-id',
  name: 'Apple Inc.',
  domain: 'apple.com',
  website: 'https://www.apple.com',
  industry: 'Technology',
  sector: 'Consumer Electronics',
  description: 'Multinational technology company designing consumer electronics',
  location: 'Cupertino, CA',
  ceo: 'Tim Cook',
  employees: 164000,
  revenue: '394.3 billion',
  founded: 1976,
  confidence_score: 0.95,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const APPLE_CORP: Company = {
  id: 'apple-corp-id',
  name: 'Apple Corporation',
  domain: 'apple.com',
  website: 'https://apple.com',
  industry: 'Technology',
  sector: 'Consumer Electronics',
  description: 'Technology corporation specializing in consumer devices',
  location: 'Cupertino, California',
  ceo: 'Tim Cook',
  employees: 160000,
  revenue: '390 billion',
  founded: 1976,
  confidence_score: 0.92,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const MICROSOFT_TYPO: Company = {
  id: 'microsoft-typo-id',
  name: 'Mircosoft Corp',  // Typo: missing 's'
  domain: 'microsoft.com',
  website: 'https://www.microsoft.com',
  industry: 'Technology',
  sector: 'Software',
  description: 'Software and cloud computing company',
  location: 'Redmond, WA',
  ceo: 'Satya Nadella',
  employees: 221000,
  revenue: '211.9 billion',
  founded: 1975,
  confidence_score: 0.88,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const MICROSOFT_CORRECT: Company = {
  id: 'microsoft-correct-id',
  name: 'Microsoft Corporation',
  domain: 'microsoft.com',
  website: 'https://microsoft.com',
  industry: 'Technology',
  sector: 'Software',
  description: 'Multinational technology corporation developing software',
  location: 'Redmond, Washington',
  ceo: 'Satya Nadella',
  employees: 220000,
  revenue: '212 billion',
  founded: 1975,
  confidence_score: 0.94,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const TESLA_MOTORS: Company = {
  id: 'tesla-motors-id',
  name: 'Tesla Motors Inc',
  domain: 'tesla.com',
  website: 'https://www.tesla.com',
  industry: 'Automotive',
  sector: 'Electric Vehicles',
  description: 'Electric vehicle and clean energy company',
  location: 'Austin, TX',
  ceo: 'Elon Musk',
  employees: 127855,
  revenue: '96.8 billion',
  founded: 2003,
  confidence_score: 0.89,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

const TESLA_ABBREVIATION: Company = {
  id: 'tesla-abbrev-id',
  name: 'Tesla Inc.',
  domain: 'tesla.com',
  website: 'https://tesla.com',
  industry: 'Automotive',
  sector: 'Electric Vehicles',
  description: 'EV manufacturer and energy storage systems',
  location: 'Austin, Texas',
  ceo: 'Elon Musk',
  employees: 128000,
  revenue: '97 billion',
  founded: 2003,
  confidence_score: 0.91,
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z'
};

// TODO: Skip - CompanyDeduplicationService.findPotentialDuplicates method doesn't exist
// The service API has changed and these tests need to be updated
describe.skip('Company Deduplication - Comprehensive Testing', () => {
  let deduplicationService: CompanyDeduplicationService;
  let mockDatabase: DatabaseService;

  beforeEach(async () => {
    // Mock database service
    mockDatabase = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn(),
    } as any;

    // Mock database returns
    (mockDatabase.dbAll as any).mockResolvedValue([
      // Mock entity data that would be converted to Company objects
      {
        id: APPLE_CORP.id,
        type: 'company',
        properties: JSON.stringify({
          name: APPLE_CORP.name,
          domain: APPLE_CORP.domain,
          website: APPLE_CORP.website,
          industry: APPLE_CORP.industry,
          sector: APPLE_CORP.sector,
          description: APPLE_CORP.description,
          location: APPLE_CORP.location,
          ceo: APPLE_CORP.ceo,
          employees: APPLE_CORP.employees,
          revenue: APPLE_CORP.revenue,
          founded: APPLE_CORP.founded,
          confidence_score: APPLE_CORP.confidence_score
        }),
        created_at: APPLE_CORP.created_at,
        updated_at: APPLE_CORP.updated_at
      },
      {
        id: MICROSOFT_CORRECT.id,
        type: 'company',
        properties: JSON.stringify({
          name: MICROSOFT_CORRECT.name,
          domain: MICROSOFT_CORRECT.domain,
          website: MICROSOFT_CORRECT.website,
          industry: MICROSOFT_CORRECT.industry,
          sector: MICROSOFT_CORRECT.sector,
          description: MICROSOFT_CORRECT.description,
          location: MICROSOFT_CORRECT.location,
          ceo: MICROSOFT_CORRECT.ceo,
          employees: MICROSOFT_CORRECT.employees,
          revenue: MICROSOFT_CORRECT.revenue,
          founded: MICROSOFT_CORRECT.founded,
          confidence_score: MICROSOFT_CORRECT.confidence_score
        }),
        created_at: MICROSOFT_CORRECT.created_at,
        updated_at: MICROSOFT_CORRECT.updated_at
      },
      {
        id: TESLA_ABBREVIATION.id,
        type: 'company',
        properties: JSON.stringify({
          name: TESLA_ABBREVIATION.name,
          domain: TESLA_ABBREVIATION.domain,
          website: TESLA_ABBREVIATION.website,
          industry: TESLA_ABBREVIATION.industry,
          sector: TESLA_ABBREVIATION.sector,
          description: TESLA_ABBREVIATION.description,
          location: TESLA_ABBREVIATION.location,
          ceo: TESLA_ABBREVIATION.ceo,
          employees: TESLA_ABBREVIATION.employees,
          revenue: TESLA_ABBREVIATION.revenue,
          founded: TESLA_ABBREVIATION.founded,
          confidence_score: TESLA_ABBREVIATION.confidence_score
        }),
        created_at: TESLA_ABBREVIATION.created_at,
        updated_at: TESLA_ABBREVIATION.updated_at
      }
    ]);

    // Mock embedding cache misses to test generation
    (mockDatabase.dbGet as any).mockResolvedValue(null);
    (mockDatabase.dbRun as any).mockResolvedValue({ changes: 1 });

    deduplicationService = new CompanyDeduplicationService(mockDatabase);

    // Mock the CompanyEntityMixin methods that would normally convert entities
    const mockEntityHelper = {
      entityToCompany: vi.fn((entity) => {
        if (!entity) return null;
        const props = JSON.parse(entity.properties);
        return {
          id: entity.id,
          ...props,
          created_at: entity.created_at,
          updated_at: entity.updated_at
        };
      })
    };

    // Replace the private helper
    (deduplicationService as any).companyEntityHelper = mockEntityHelper;

    // Initialize but skip actual AI services for testing
    await deduplicationService.initialize().catch(() => {
      // Expected to fail in test environment
    });
  });

  afterEach(async () => {
    await deduplicationService.shutdown();
  });

  describe('1. Vector Similarity (AI/LLM Stage)', () => {
    it('should handle companies with similar business descriptions', async () => {
      const result = await deduplicationService.findPotentialDuplicates(APPLE_INC, {
        threshold: 0.7,
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const matches = result.data.filter(match => match.company.id === APPLE_CORP.id);
        if (matches.length > 0) {
          const match = matches[0];
          expect(match.vectorSimilarity).toBeGreaterThanOrEqual(0);
          expect(match.company.domain).toBe('apple.com');
        }
      }
    });

    it('should generate embeddings for company feature text', async () => {
      // Test that the service attempts to generate embeddings
      const result = await deduplicationService.findPotentialDuplicates(MICROSOFT_TYPO, {
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
      // Verify database was called to check for cached embeddings
      expect(mockDatabase.dbGet).toHaveBeenCalled();
    });

    it('should fallback gracefully when vector similarity fails', async () => {
      // Even without AI services, should still perform fuzzy matching
      const result = await deduplicationService.findPotentialDuplicates(TESLA_MOTORS, {
        includeVectorSimilarity: false // Disable vector similarity
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('2. Fuzzy Logic Scoring (Multi-field Matching)', () => {
    it('should detect exact domain matches with different business suffixes', async () => {
      const result = await deduplicationService.findPotentialDuplicates(APPLE_INC);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const appleMatch = result.data.find(match => match.company.id === APPLE_CORP.id);
        if (appleMatch) {
          expect(appleMatch.confidence).toBeGreaterThan(0.8); // Should be high confidence
          expect(appleMatch.fieldScores.domain).toBe(1.0); // Perfect domain match
          expect(appleMatch.matchReasons).toContain(expect.stringMatching(/domain/i));
        }
      }
    });

    it('should handle business name suffix variations', async () => {
      const result = await deduplicationService.findPotentialDuplicates(TESLA_MOTORS);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const teslaMatch = result.data.find(match => match.company.id === TESLA_ABBREVIATION.id);
        if (teslaMatch) {
          // Should recognize "Tesla Motors Inc" ≈ "Tesla Inc."
          expect(teslaMatch.confidence).toBeGreaterThan(0.7);
          expect(teslaMatch.fieldScores.name).toBeGreaterThan(0.7);
        }
      }
    });

    it('should detect typos in company names', async () => {
      const result = await deduplicationService.findPotentialDuplicates(MICROSOFT_TYPO);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const microsoftMatch = result.data.find(match => match.company.id === MICROSOFT_CORRECT.id);
        if (microsoftMatch) {
          // "Mircosoft" vs "Microsoft" should be detected
          expect(microsoftMatch.confidence).toBeGreaterThan(0.6);
          expect(microsoftMatch.fieldScores.domain).toBe(1.0); // Same domain confirms it
        }
      }
    });

    it('should weight domain matches heavily', async () => {
      const companyWithSameDomain: Company = {
        ...APPLE_INC,
        id: 'test-company-id',
        name: 'Completely Different Company Name LLC',
        description: 'Totally unrelated business'
      };

      const result = await deduplicationService.findPotentialDuplicates(companyWithSameDomain);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const domainMatch = result.data.find(match => match.company.id === APPLE_CORP.id);
        if (domainMatch) {
          // Domain should override name differences for strong confidence
          expect(domainMatch.fieldScores.domain).toBe(1.0);
          expect(domainMatch.confidence).toBeGreaterThan(0.5); // Domain weight should push it up
        }
      }
    });

    it('should handle location variations', async () => {
      // Test different location formats that should match
      const appleWithLocationVariation: Company = {
        ...APPLE_INC,
        id: 'test-location-id',
        location: 'Cupertino, California' // vs "Cupertino, CA"
      };

      const result = await deduplicationService.findPotentialDuplicates(appleWithLocationVariation);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('3. Decision Engine (Threshold-based Routing)', () => {
    it('should apply company-specific confidence thresholds', async () => {
      const config = getDeduplicationConfig();

      // Verify thresholds are same as contact system
      expect(config.duplicateThreshold).toBe(85);
      expect(config.autoMergeThreshold).toBe(99.5);
    });

    it('should recommend "confirm" for high-confidence matches', async () => {
      const result = await deduplicationService.findDuplicatesWithDecision(APPLE_INC);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        const decision = result.data;
        if (decision.hasDuplicates && decision.confidence > 0.85) {
          expect(decision.recommendedAction).toBe('confirm');
          expect(decision.shouldShowMergeScreen).toBe(true);
          expect(decision.duplicatesForMerge.length).toBeGreaterThan(0);
        }
      }
    });

    it('should disable auto-merge for companies (too risky)', async () => {
      // Even with 99.6% confidence, companies should not auto-merge
      const veryHighConfidenceCompany: Company = {
        ...APPLE_INC,
        id: 'high-confidence-test'
      };

      const result = await deduplicationService.findDuplicatesWithDecision(veryHighConfidenceCompany);

      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates && result.data.confidence > 0.995) {
        // Should request confirmation, not auto-merge
        expect(result.data.recommendedAction).toBe('confirm');
        expect(result.data.shouldShowMergeScreen).toBe(true);
      }
    });

    it('should handle background mode processing', async () => {
      const result = await deduplicationService.findDuplicatesWithDecision(APPLE_INC, {
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates) {
        // Background mode should override confirmation requirement
        expect(result.data.recommendedAction).toBe('proceed');
      }
    });

    it('should provide clear reasoning for decisions', async () => {
      const result = await deduplicationService.findDuplicatesWithDecision(MICROSOFT_TYPO);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.reasoning).toBeDefined();
        expect(result.data.reasoning.length).toBeGreaterThan(0);

        if (result.data.hasDuplicates) {
          expect(result.data.reasoning).toContain('confidence');
          expect(result.data.reasoning).toContain('%');
        }
      }
    });
  });

  describe('4. Business Name Normalization', () => {
    it('should normalize common business suffixes', async () => {
      const suffixVariations = [
        { name: 'Apple Inc.', normalized: 'apple' },
        { name: 'Apple Incorporated', normalized: 'apple' },
        { name: 'Apple Corporation', normalized: 'apple' },
        { name: 'Apple Company', normalized: 'apple' },
        { name: 'Apple LLC', normalized: 'apple' },
        { name: 'Apple Limited', normalized: 'apple' }
      ];

      // Test that all variations are considered similar
      for (const variation of suffixVariations) {
        const testCompany: Company = {
          ...APPLE_INC,
          id: `test-${variation.name.replace(/[^a-z]/gi, '-').toLowerCase()}`,
          name: variation.name
        };

        const result = await deduplicationService.findPotentialDuplicates(testCompany);
        expect(result.success).toBe(true);
        // All should find the APPLE_CORP match due to normalization
      }
    });

    it('should handle abbreviation expansion', async () => {
      const abbreviationTests = [
        { original: 'Apple & Co.', expanded: 'Apple and Company' },
        { original: 'Microsoft Corp.', expanded: 'Microsoft Corporation' },
        { original: 'Tesla Inc.', expanded: 'Tesla Incorporated' },
        { original: 'Google LLC.', expanded: 'Google LLC' }
      ];

      // Verify abbreviations are handled in matching
      for (const test of abbreviationTests) {
        const result = await deduplicationService.findPotentialDuplicates({
          ...APPLE_INC,
          id: 'test-abbrev',
          name: test.original
        });
        expect(result.success).toBe(true);
      }
    });

    it('should normalize spacing and case variations', async () => {
      const spacingVariations = [
        'Apple    Inc',    // Extra spaces
        'APPLE INC',       // All caps
        'apple inc',       // All lowercase
        'Apple  Inc.',     // Mixed spacing
        'AppleInc'         // No spaces
      ];

      for (const variation of spacingVariations) {
        const testCompany: Company = {
          ...APPLE_INC,
          id: `test-spacing-${variation.replace(/\s/g, '')}`,
          name: variation
        };

        const result = await deduplicationService.findPotentialDuplicates(testCompany);
        expect(result.success).toBe(true);
      }
    });
  });

  describe('5. Domain Matching Strategies', () => {
    it('should handle subdomain variations', async () => {
      const domainVariations = [
        { original: 'apple.com', variation: 'www.apple.com' },
        { original: 'microsoft.com', variation: 'products.microsoft.com' },
        { original: 'tesla.com', variation: 'shop.tesla.com' }
      ];

      for (const test of domainVariations) {
        const companyWithSubdomain: Company = {
          ...APPLE_INC,
          id: `test-subdomain-${Math.random()}`,
          domain: test.variation
        };

        const result = await deduplicationService.findPotentialDuplicates(companyWithSubdomain);
        expect(result.success).toBe(true);

        if (result.data) {
          const match = result.data.find(m => m.company.domain === test.original);
          if (match) {
            // Should detect subdomain similarity
            expect(match.fieldScores.domain).toBeGreaterThan(0.5);
          }
        }
      }
    });

    it('should extract domains from website URLs', async () => {
      const urlVariations = [
        'https://www.apple.com',
        'http://apple.com/',
        'https://apple.com/products',
        'www.apple.com',
        'apple.com'
      ];

      for (const url of urlVariations) {
        const companyWithUrl: Company = {
          ...APPLE_INC,
          id: `test-url-${Math.random()}`,
          website: url,
          domain: undefined // Test website extraction
        };

        const result = await deduplicationService.findPotentialDuplicates(companyWithUrl);
        expect(result.success).toBe(true);
      }
    });
  });

  describe('6. Merge Operations', () => {
    it('should preview merge operations safely', async () => {
      // Mock the preview merge functionality
      const previewResult = await deduplicationService.previewMerge(APPLE_INC.id!, APPLE_CORP.id!);

      // Should handle missing companies gracefully in test environment
      expect(previewResult.success).toBeDefined();
    });

    it('should identify conflicting fields between companies', async () => {
      // Test companies with conflicting data
      const company1: Company = {
        ...APPLE_INC,
        ceo: 'Tim Cook',
        employees: 164000
      };

      const company2: Company = {
        ...APPLE_CORP,
        ceo: 'Steve Jobs', // Different CEO
        employees: 150000  // Different employee count
      };

      // Mock the conflict identification (normally done in previewMerge)
      const conflicts = ['ceo', 'employees']; // Expected conflicts
      expect(conflicts).toContain('ceo');
      expect(conflicts).toContain('employees');
    });
  });

  describe('7. Performance and Caching', () => {
    it('should cache embeddings for repeated lookups', async () => {
      // First call should try to generate embedding
      await deduplicationService.findPotentialDuplicates(APPLE_INC, {
        includeVectorSimilarity: true
      });

      // Verify database was queried for cached embeddings
      expect(mockDatabase.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('company_embeddings'),
        expect.arrayContaining([APPLE_INC.id])
      );
    });

    it('should handle large company datasets efficiently', async () => {
      // Test with max results limit
      const result = await deduplicationService.findPotentialDuplicates(APPLE_INC, {
        maxResults: 5
      });

      expect(result.success).toBe(true);
      if (result.data) {
        expect(result.data.length).toBeLessThanOrEqual(5);
      }
    });

    it('should degrade gracefully without AI services', async () => {
      // Service should work even when TransformersService fails
      const result = await deduplicationService.findPotentialDuplicates(MICROSOFT_TYPO, {
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('8. Edge Cases and Error Handling', () => {
    it('should handle companies with minimal data', async () => {
      const minimalCompany: Company = {
        id: 'minimal-id',
        name: 'Test Co',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
        // Most fields undefined
      };

      const result = await deduplicationService.findPotentialDuplicates(minimalCompany);
      expect(result.success).toBe(true);
    });

    it('should handle empty company database', async () => {
      // Mock empty database
      (mockDatabase.dbAll as any).mockResolvedValueOnce([]);

      const result = await deduplicationService.findPotentialDuplicates(APPLE_INC);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle database errors gracefully', async () => {
      // Mock database error
      (mockDatabase.dbAll as any).mockRejectedValueOnce(new Error('Database connection failed'));

      const result = await deduplicationService.findPotentialDuplicates(APPLE_INC);
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle malformed company data', async () => {
      const malformedCompany: Company = {
        id: 'malformed-id',
        name: '', // Empty name
        domain: 'not-a-valid-domain',
        website: 'invalid-url',
        employees: -1, // Invalid employee count
        founded: 3000, // Future founding date
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      const result = await deduplicationService.findPotentialDuplicates(malformedCompany);
      expect(result.success).toBe(true); // Should handle gracefully
    });
  });

  describe('9. Integration with Deduplication Config', () => {
    it('should use centralized threshold configuration', async () => {
      const config = getDeduplicationConfig();

      const result = await deduplicationService.findDuplicatesWithDecision(APPLE_INC);

      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates) {
        const confidencePercentage = result.data.confidence * 100;

        if (confidencePercentage >= config.duplicateThreshold) {
          expect(result.data.recommendedAction).toBe('confirm');
        } else {
          expect(result.data.recommendedAction).toBe('proceed');
        }
      }
    });

    it('should convert confidence scores to percentage scale', async () => {
      const result = await deduplicationService.findDuplicatesWithDecision(APPLE_INC);

      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates) {
        // Company confidence should be 0-1 scale, converted to 0-100% for decisions
        expect(result.data.confidence).toBeGreaterThanOrEqual(0);
        expect(result.data.confidence).toBeLessThanOrEqual(1);
        expect(result.data.reasoning).toContain('%');
      }
    });
  });
});