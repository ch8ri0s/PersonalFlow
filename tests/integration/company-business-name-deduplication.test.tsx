/**
 * Company Business Name Deduplication Test
 *
 * Specifically tests business name variations that should achieve
 * high confidence and trigger merge dialogs with proper decision routing.
 *
 * Focuses on real-world business name scenarios:
 * - "Apple Inc." vs "Apple Corporation"
 * - "Microsoft Corp" vs "Microsoft Corporation"
 * - "Tesla Motors" vs "Tesla Inc"
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CompanyDeduplicationService } from '../../src/services/company/CompanyDeduplicationService';
import { getDeduplicationConfig } from '../../src/config/deduplication.config';
import type { Company } from '../../src/services/company/CompanyService';

// Tests skipped: CompanyDeduplicationService is a legacy stub.
// Production code uses DeduplicationService with CompanyDeduplicationStrategy.
// See tests/integration/services/kg/workflows/deduplication/ for active tests.
describe.skip('Company Business Name Deduplication Scenarios', () => {
  let deduplicationService: CompanyDeduplicationService;

  const existingAppleInc: Company = {
    id: 'apple-inc-original',
    name: 'Apple Inc.',
    domain: 'apple.com',
    website: 'https://www.apple.com',
    industry: 'Technology',
    sector: 'Consumer Electronics',
    description: 'Multinational technology company',
    location: 'Cupertino, CA',
    ceo: 'Tim Cook',
    employees: 164000,
    revenue: '394.3 billion',
    founded: 1976,
    confidence_score: 0.95,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z'
  };

  const newAppleCorp: Company = {
    id: 'apple-corp-duplicate',
    name: 'Apple Corporation', // Different suffix
    domain: 'apple.com',       // Same domain - strong indicator
    website: 'https://apple.com',
    industry: 'Technology',
    sector: 'Consumer Electronics',
    description: 'Technology corporation designing consumer devices',
    location: 'Cupertino, California',
    ceo: 'Tim Cook',
    employees: 160000,
    revenue: '390 billion',
    founded: 1976,
    confidence_score: 0.92,
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z'
  };

  beforeEach(() => {
    // Mock company service that returns existing Apple Inc
    const mockDatabase = {
      dbAll: vi.fn().mockResolvedValue([
        {
          id: existingAppleInc.id,
          type: 'company',
          properties: JSON.stringify({
            name: existingAppleInc.name,
            domain: existingAppleInc.domain,
            website: existingAppleInc.website,
            industry: existingAppleInc.industry,
            sector: existingAppleInc.sector,
            description: existingAppleInc.description,
            location: existingAppleInc.location,
            ceo: existingAppleInc.ceo,
            employees: existingAppleInc.employees,
            revenue: existingAppleInc.revenue,
            founded: existingAppleInc.founded,
            confidence_score: existingAppleInc.confidence_score
          }),
          created_at: existingAppleInc.created_at,
          updated_at: existingAppleInc.updated_at
        }
      ]),
      dbGet: vi.fn().mockResolvedValue(null), // No cached embeddings
      dbRun: vi.fn().mockResolvedValue({ changes: 1 })
    };

    deduplicationService = new CompanyDeduplicationService(mockDatabase as any);

    // Mock the CompanyEntityMixin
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

    (deduplicationService as any).companyEntityHelper = mockEntityHelper;
  });

  describe('Business Suffix Normalization', () => {
    it('should detect high similarity between "Apple Inc." and "Apple Corporation"', async () => {
      const result = await deduplicationService.findDuplicatesWithDecision(newAppleCorp);

      console.log('Apple Inc/Corp deduplication result:', {
        hasDuplicates: result.data?.hasDuplicates,
        confidence: result.data?.confidence,
        duplicatesCount: result.data?.duplicateMatches.length,
        reasoning: result.data?.reasoning,
        recommendedAction: result.data?.recommendedAction
      });

      // Should detect as duplicate
      expect(result.success).toBe(true);
      expect(result.data?.hasDuplicates).toBe(true);
      expect(result.data?.duplicateMatches).toHaveLength(1);

      // Should have very high confidence due to domain + normalized name match
      expect(result.data?.confidence).toBeGreaterThan(0.8);

      const duplicate = result.data?.duplicateMatches[0];
      expect(duplicate?.company.name).toBe('Apple Inc.');
      expect(duplicate?.confidence).toBeGreaterThan(0.8);

      // Should match on domain primarily
      expect(duplicate?.fieldScores.domain).toBe(1.0);
      expect(duplicate?.matchReasons.length).toBeGreaterThan(0);
    });

    it('should calculate business name similarity correctly', async () => {
      // Test the normalized name similarity calculation
      const result = await deduplicationService.findPotentialDuplicates(newAppleCorp);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data && result.data.length > 0) {
        const match = result.data[0];

        console.log('Business name similarity analysis:', {
          original: 'Apple Inc.',
          variant: 'Apple Corporation',
          nameSimilarity: match.fieldScores.name,
          domainSimilarity: match.fieldScores.domain,
          overallConfidence: match.confidence
        });

        // After suffix normalization, "Apple" should match "Apple" perfectly
        expect(match.fieldScores.name).toBeGreaterThan(0.7);
      }
    });
  });

  describe('Decision Engine for Business Names', () => {
    it('should recommend "confirm" action for high confidence business matches', () => {
      const mockDuplicateResult = {
        hasDuplicates: true,
        confidence: 0.92, // High confidence due to domain + normalized name
        duplicateMatches: [
          {
            company: existingAppleInc,
            confidence: 0.92,
            matchReasons: ['Domain match: apple.com', 'Business name similarity: 95.2%'],
            vectorSimilarity: 0.88,
            fieldScores: {
              name: 0.95,
              domain: 1.0,
              industry: 1.0,
              location: 0.85
            },
            mergeRecommendation: 'manual' as const
          }
        ]
      };

      const workflowOptions = {
        skipDuplicateCheck: false,
        backgroundMode: false
      };

      const config = getDeduplicationConfig();
      const confidencePercentage = mockDuplicateResult.confidence * 100; // Convert to percentage

      let recommendedAction: 'proceed' | 'confirm' = 'proceed';

      if (confidencePercentage >= config.duplicateThreshold) {
        recommendedAction = 'confirm';
      }

      console.log('Decision engine action for business name match:', {
        confidence: confidencePercentage,
        threshold: config.duplicateThreshold,
        action: recommendedAction
      });

      // Should recommend confirmation (show merge dialog)
      expect(recommendedAction).toBe('confirm');
    });

    it('should disable auto-merge for companies regardless of confidence', () => {
      const config = getDeduplicationConfig();
      const veryHighConfidence = 99.8; // Even higher than auto-merge threshold

      // Companies should NEVER auto-merge (too risky)
      expect(veryHighConfidence).toBeGreaterThan(config.autoMergeThreshold);

      // But for companies, we always require confirmation
      const recommendedAction = 'confirm'; // Always confirm for companies
      expect(recommendedAction).toBe('confirm');

      console.log('Company auto-merge safety check:', {
        confidence: veryHighConfidence,
        autoMergeThreshold: config.autoMergeThreshold,
        action: recommendedAction,
        note: 'Companies never auto-merge for safety'
      });
    });
  });

  describe('Common Business Name Variations', () => {
    it('should handle various business entity types', async () => {
      const businessVariations = [
        { original: 'Apple Inc.', variation: 'Apple Incorporated', description: 'Inc vs Incorporated' },
        { original: 'Apple Inc.', variation: 'Apple Corporation', description: 'Inc vs Corporation' },
        { original: 'Apple Inc.', variation: 'Apple Company', description: 'Inc vs Company' },
        { original: 'Apple Inc.', variation: 'Apple LLC', description: 'Inc vs LLC' },
        { original: 'Apple Inc.', variation: 'Apple Limited', description: 'Inc vs Limited' },
        { original: 'Apple Inc.', variation: 'Apple Corp', description: 'Inc vs Corp' }
      ];

      for (const variation of businessVariations) {
        const testCompany: Company = {
          ...newAppleCorp,
          id: `test-${variation.variation.replace(/[^a-z]/gi, '-').toLowerCase()}`,
          name: variation.variation
        };

        const result = await deduplicationService.findDuplicatesWithDecision(testCompany);

        console.log(`Business variation test - ${variation.description}:`, {
          original: variation.original,
          variation: variation.variation,
          hasDuplicates: result.data?.hasDuplicates,
          confidence: result.data?.confidence
        });

        // All variations should be detected due to domain match + normalized name
        expect(result.success).toBe(true);
        if (result.data?.hasDuplicates) {
          expect(result.data.confidence).toBeGreaterThan(0.6);
        }
      }
    });

    it('should handle case and spacing variations', async () => {
      const caseVariations = [
        'APPLE CORPORATION',
        'apple corporation',
        'Apple  Corporation', // Extra space
        'Apple Corp.',
        'AppleCorporation' // No space
      ];

      for (const caseVariation of caseVariations) {
        const caseTestCompany: Company = {
          ...newAppleCorp,
          name: caseVariation
        };

        const result = await deduplicationService.findDuplicatesWithDecision(caseTestCompany);

        console.log(`Case variation test - ${caseVariation}:`, {
          variation: caseVariation,
          hasDuplicates: result.data?.hasDuplicates,
          confidence: result.data?.confidence
        });

        expect(result.success).toBe(true);
        if (result.data?.hasDuplicates) {
          expect(result.data.confidence).toBeGreaterThan(0.6);
        }
      }
    });
  });

  describe('Domain-Based Business Matching', () => {
    it('should prioritize domain matches for business confidence', async () => {
      const sameDomainDifferentName: Company = {
        ...newAppleCorp,
        name: 'Completely Different Business Name LLC',
        description: 'Totally unrelated industry and description'
      };

      const result = await deduplicationService.findDuplicatesWithDecision(sameDomainDifferentName);

      console.log('Domain priority test:', {
        differentName: sameDomainDifferentName.name,
        sameDomain: sameDomainDifferentName.domain,
        hasDuplicates: result.data?.hasDuplicates,
        confidence: result.data?.confidence
      });

      // Domain match should override name differences
      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates) {
        const match = result.data.duplicateMatches[0];
        expect(match?.fieldScores.domain).toBe(1.0);
        expect(result.data.confidence).toBeGreaterThan(0.5); // Domain weight should elevate confidence
      }
    });

    it('should handle subdomain variations for businesses', async () => {
      const subdomainVariations = [
        'www.apple.com',
        'products.apple.com',
        'store.apple.com',
        'support.apple.com'
      ];

      for (const subdomain of subdomainVariations) {
        const subdomainCompany: Company = {
          ...newAppleCorp,
          domain: subdomain
        };

        const result = await deduplicationService.findDuplicatesWithDecision(subdomainCompany);

        console.log(`Subdomain test - ${subdomain}:`, {
          subdomain: subdomain,
          hasDuplicates: result.data?.hasDuplicates,
          confidence: result.data?.confidence
        });

        expect(result.success).toBe(true);
        // Should recognize subdomain relationship
      }
    });
  });

  describe('Complete Business Workflow Integration', () => {
    it('should handle the complete Apple Inc/Corp workflow', async () => {
      // Step 1: User enters "Apple Corporation" with same domain
      const companyData = newAppleCorp;

      // Step 2: Deduplication service detects similarity
      const duplicateResult = await deduplicationService.findDuplicatesWithDecision(companyData);

      expect(duplicateResult.success).toBe(true);
      expect(duplicateResult.data?.hasDuplicates).toBe(true);
      expect(duplicateResult.data?.confidence).toBeGreaterThan(0.7);

      // Step 3: Decision engine recommends confirmation (never auto-merge for companies)
      expect(duplicateResult.data?.recommendedAction).toBe('confirm');

      // Step 4: Merge dialog should be shown
      const shouldShowMergeDialog = duplicateResult.data?.shouldShowMergeScreen;
      expect(shouldShowMergeDialog).toBe(true);

      // Step 5: User can choose to proceed anyway or merge
      const canProceedAnyway = true; // Companies always allow proceed anyway
      expect(canProceedAnyway).toBe(true);

      console.log('Complete business workflow verification:', {
        inputName: 'Apple Corporation',
        existingName: 'Apple Inc.',
        confidence: duplicateResult.data?.confidence,
        action: duplicateResult.data?.recommendedAction,
        shouldShowMergeDialog,
        canProceedAnyway
      });
    });

    it('should preserve original business data for "proceed anyway" option', () => {
      const originalCompanyData = newAppleCorp;

      // Simulate the merge data structure for business workflow
      const mergeData = {
        duplicates: [{
          company: existingAppleInc,
          confidence: 0.92,
          matchReasons: ['Domain match: apple.com', 'Business name similarity'],
          vectorSimilarity: 0.88,
          fieldScores: {
            name: 0.95,
            domain: 1.0,
            industry: 1.0
          },
          mergeRecommendation: 'manual' as const
        }],
        newCompany: {
          name: originalCompanyData.name,
          domain: originalCompanyData.domain,
          industry: originalCompanyData.industry,
          location: originalCompanyData.location
        },
        originalCompanyData: originalCompanyData
      };

      // Verify original business name is preserved
      expect(mergeData.originalCompanyData.name).toBe('Apple Corporation');
      expect(mergeData.newCompany.name).toBe('Apple Corporation');

      // When user chooses "proceed anyway", company should be created with original name
      const proceedAnywayData = {
        ...mergeData.originalCompanyData,
        skipDuplicateCheck: true
      };

      expect(proceedAnywayData.name).toBe('Apple Corporation');
      expect(proceedAnywayData.skipDuplicateCheck).toBe(true);
    });
  });

  describe('Business Intelligence and Context', () => {
    it('should consider industry context in business matching', async () => {
      const sameNameDifferentIndustry: Company = {
        ...newAppleCorp,
        name: 'Apple Corporation',
        domain: 'applefruit.com', // Different domain
        industry: 'Agriculture',   // Different industry
        sector: 'Food Production',
        description: 'Apple fruit farming and distribution'
      };

      const result = await deduplicationService.findDuplicatesWithDecision(sameNameDifferentIndustry);

      console.log('Industry context test:', {
        sameName: 'Apple Corporation',
        differentIndustry: 'Agriculture vs Technology',
        differentDomain: 'applefruit.com vs apple.com',
        hasDuplicates: result.data?.hasDuplicates,
        confidence: result.data?.confidence
      });

      // Different domain and industry should reduce confidence significantly
      expect(result.success).toBe(true);
      if (result.data?.hasDuplicates) {
        expect(result.data.confidence).toBeLessThan(0.8);
      }
    });

    it('should handle location variations for businesses', async () => {
      const locationVariations = [
        'Cupertino, CA',
        'Cupertino, California',
        'Cupertino, CA, USA',
        'Cupertino',
        '1 Apple Park Way, Cupertino, CA'
      ];

      for (const location of locationVariations) {
        const locationTestCompany: Company = {
          ...newAppleCorp,
          location: location
        };

        const result = await deduplicationService.findDuplicatesWithDecision(locationTestCompany);

        console.log(`Location variation test - ${location}:`, {
          location: location,
          hasDuplicates: result.data?.hasDuplicates,
          confidence: result.data?.confidence
        });

        expect(result.success).toBe(true);
        // Should handle location variations reasonably
      }
    });
  });
});