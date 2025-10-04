/**
 * Company Extraction Unit Tests
 *
 * Tests for Step 2: Company extraction from contact data
 *
 * Coverage areas:
 * - Company extraction from LinkedIn URLs
 * - Company extraction from job titles
 * - Company extraction from bio/notes
 * - Company name normalization
 * - Company similarity matching
 * - Find or create company logic
 * - Multiple company mentions handling
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IntelligenceService } from '../../../../src/services/kg/IntelligenceService';
import { EntityService } from '../../../../src/services/kg/EntityService';
import { SearchService } from '../../../../src/services/kg/SearchService';
import {
  COMPANY_EXTRACTION_TEST_DATA,
  COMPANY_SIMILARITY_TESTS,
  COMPANY_EDGE_CASES,
  createContactWithCompanyMention,
  createCompanyEntity,
} from '../../../fixtures/step2TestData';
import type { DatabaseService } from '../../../../src/types/services';

describe('Company Extraction from Contact Data', () => {
  let intelligenceService: IntelligenceService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockSearchService: any;
  let mockRelationshipService: any;
  let mockTransformersService: any;
  let mockHTMLParserService: any;

  beforeEach(() => {
    // Mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1 }),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
          finalize: vi.fn(),
        }),
        transaction: vi.fn((fn) => fn),
        pragma: vi.fn().mockReturnValue([]),
        exec: vi.fn(),
        close: vi.fn(),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined),
    } as any;

    // Mock services
    mockEntityService = {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      getEntitiesByType: vi.fn(),
    };

    mockRelationshipService = {
      createRelation: vi.fn(),
    };

    mockSearchService = {
      search: vi.fn(),
      findByEmail: vi.fn(),
      findDuplicates: vi.fn(),
    };

    mockTransformersService = {
      extractEntitiesWithLLM: vi.fn(),
      generateEmbedding: vi.fn(),
      findSimilar: vi.fn(),
    };

    mockHTMLParserService = {
      parseLinkedInProfile: vi.fn(),
      parseCompanyData: vi.fn(),
      cleanForLLM: vi.fn(),
    };

    intelligenceService = new IntelligenceService(
      mockDb,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockTransformersService,
      mockHTMLParserService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('extractCompanyFromJobTitle', () => {
    it('should extract company from "at Company" pattern', () => {
      const jobTitle = 'Software Engineer at Google';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Google');
    });

    it('should extract company from "@ Company" pattern', () => {
      const jobTitle = 'Product Manager @ Microsoft';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Microsoft');
    });

    it('should extract company from "Company, Role" pattern', () => {
      const jobTitle = 'Apple Inc, Senior Developer';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Apple Inc');
    });

    it('should extract company from "- Company" pattern', () => {
      const jobTitle = 'Data Scientist - Amazon';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Amazon');
    });

    it('should extract company from "for Company" pattern', () => {
      const jobTitle = 'Consultant for Acme Corporation';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Acme Corporation');
    });

    it('should return null when no company mentioned', () => {
      const jobTitle = 'Senior Software Engineer';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBeNull();
    });

    it('should handle complex job titles with multiple patterns', () => {
      const jobTitle = 'VP of Engineering at Startup Inc (formerly Google)';
      const extracted = extractCompanyFromJobTitle(jobTitle);

      expect(extracted).toBe('Startup Inc'); // Should extract primary mention
    });

    it('should normalize company suffixes', () => {
      const testCases = COMPANY_EXTRACTION_TEST_DATA.JOB_TITLE_EXTRACTION;

      testCases.forEach(({ job_title, expectedCompany }) => {
        const extracted = extractCompanyFromJobTitle(job_title);
        if (expectedCompany) {
          expect(extracted).toBe(expectedCompany);
        } else {
          expect(extracted).toBeNull();
        }
      });
    });
  });

  describe('extractCompanyFromBio', () => {
    it('should extract single company mention from bio', () => {
      const bio = 'I work at Facebook as a software engineer';
      const extracted = extractCompaniesFromText(bio);

      expect(extracted).toContain('Facebook');
      expect(extracted.length).toBeGreaterThan(0);
    });

    it('should extract multiple company mentions', () => {
      const bio = 'Former Google employee, now at Netflix';
      const extracted = extractCompaniesFromText(bio);

      expect(extracted).toContain('Google');
      expect(extracted).toContain('Netflix');
    });

    it('should extract companies with common patterns', () => {
      const bio = 'Founder of Startup Inc. Previously worked at IBM and Oracle.';
      const extracted = extractCompaniesFromText(bio);

      expect(extracted).toContain('Startup Inc');
      expect(extracted).toContain('IBM');
      expect(extracted).toContain('Oracle');
    });

    it('should return empty array when no companies found', () => {
      const bio = 'Just a regular person with no company mentions';
      const extracted = extractCompaniesFromText(bio);

      expect(extracted).toEqual([]);
    });

    it('should handle company names with special characters', () => {
      const bio = "I work at O'Reilly Media and previously at AT&T";
      const extracted = extractCompaniesFromText(bio);

      expect(extracted).toContain("O'Reilly Media");
      expect(extracted).toContain('AT&T');
    });
  });

  describe('normalizeCompanyName', () => {
    it('should remove common suffixes', () => {
      const testCases = COMPANY_EXTRACTION_TEST_DATA.COMPANY_NORMALIZATIONS;

      testCases.forEach(({ input, normalized }) => {
        const result = normalizeCompanyName(input);
        expect(result).toBe(normalized);
      });
    });

    it('should handle Inc., LLC, Corp variations', () => {
      expect(normalizeCompanyName('Google Inc.')).toBe('Google');
      expect(normalizeCompanyName('Google, Inc')).toBe('Google');
      expect(normalizeCompanyName('Google LLC')).toBe('Google');
      expect(normalizeCompanyName('Google Corporation')).toBe('Google');
    });

    it('should preserve company names without suffixes', () => {
      expect(normalizeCompanyName('Google')).toBe('Google');
      expect(normalizeCompanyName('Microsoft')).toBe('Microsoft');
    });

    it('should handle & Co. patterns', () => {
      expect(normalizeCompanyName('JP Morgan Chase & Co.')).toBe('JP Morgan Chase');
      expect(normalizeCompanyName('Procter & Gamble')).toBe('Procter & Gamble');
    });

    it('should trim whitespace', () => {
      expect(normalizeCompanyName('  Google Inc.  ')).toBe('Google');
      expect(normalizeCompanyName('\tMicrosoft Corporation\n')).toBe('Microsoft');
    });
  });

  describe('findOrCreateCompany', () => {
    it('should return existing company if exact match found', async () => {
      const existingCompany = createCompanyEntity('Google');

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existingCompany, similarity: 1.0 }],
      });

      const result = await findOrCreateCompany('Google', mockEntityService, mockSearchService);

      expect(result.success).toBe(true);
      expect(result.data.id).toBe(existingCompany.id);
      expect(result.data.isNew).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should return similar company if high similarity', async () => {
      const existingCompany = createCompanyEntity('Google Inc');

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existingCompany, similarity: 0.95 }],
      });

      const result = await findOrCreateCompany('Google', mockEntityService, mockSearchService);

      expect(result.success).toBe(true);
      expect(result.data.id).toBe(existingCompany.id);
      expect(result.data.isNew).toBe(false);
      expect(result.data.similarity).toBe(0.95);
    });

    it('should create new company if no match found', async () => {
      const newCompany = createCompanyEntity('New Startup');

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: newCompany,
      });

      const result = await findOrCreateCompany('New Startup', mockEntityService, mockSearchService);

      expect(result.success).toBe(true);
      expect(result.data.isNew).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Company',
        expect.objectContaining({ company_name: 'New Startup' })
      );
    });

    it('should create new company if similarity too low', async () => {
      const existingCompany = createCompanyEntity('Different Company');

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existingCompany, similarity: 0.5 }], // Below threshold
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createCompanyEntity('Target Company'),
      });

      const result = await findOrCreateCompany(
        'Target Company',
        mockEntityService,
        mockSearchService,
        0.8 // Threshold
      );

      expect(result.success).toBe(true);
      expect(result.data.isNew).toBe(true);
    });

    it('should handle normalized company names', async () => {
      const existingCompany = createCompanyEntity('Google');

      mockSearchService.search.mockResolvedValue({
        success: true,
        data: [{ entity: existingCompany, similarity: 1.0 }],
      });

      const result = await findOrCreateCompany(
        'Google Inc.',
        mockEntityService,
        mockSearchService
      );

      expect(result.success).toBe(true);
      expect(result.data.id).toBe(existingCompany.id);
      // Should search with normalized name
      expect(mockSearchService.search).toHaveBeenCalledWith(
        expect.objectContaining({ query: expect.stringContaining('Google') })
      );
    });
  });

  describe('calculateCompanySimilarity', () => {
    it('should return high similarity for exact matches', () => {
      const similarity = calculateCompanySimilarity('Google', 'Google');
      expect(similarity).toBeGreaterThan(0.95);
    });

    it('should return high similarity for suffix variations', () => {
      const similarity = calculateCompanySimilarity('Google', 'Google Inc.');
      expect(similarity).toBeGreaterThan(0.90);
    });

    it('should return moderate similarity for related names', () => {
      const testCases = COMPANY_SIMILARITY_TESTS;

      testCases.forEach(({ name1, name2, expectedSimilarity }) => {
        const similarity = calculateCompanySimilarity(name1, name2);
        expect(similarity).toBeCloseTo(expectedSimilarity, 1);
      });
    });

    it('should return low similarity for different companies', () => {
      const similarity = calculateCompanySimilarity('Google', 'Microsoft');
      expect(similarity).toBeLessThan(0.2);
    });

    it('should handle case insensitivity', () => {
      const similarity = calculateCompanySimilarity('GOOGLE', 'google');
      expect(similarity).toBeGreaterThan(0.95);
    });

    it('should handle abbreviations', () => {
      const similarity = calculateCompanySimilarity('IBM', 'International Business Machines');
      expect(similarity).toBeGreaterThan(0.5);
    });
  });

  describe('Edge Cases - Special Characters', () => {
    it('should handle apostrophes in company names', () => {
      COMPANY_EDGE_CASES.SPECIAL_CHARACTERS.forEach((companyName) => {
        const normalized = normalizeCompanyName(companyName);
        expect(normalized).toBeTruthy();
        expect(normalized).not.toContain('Inc');
        expect(normalized).not.toContain('LLC');
      });
    });

    it('should handle international characters', () => {
      COMPANY_EDGE_CASES.INTERNATIONAL.forEach((companyName) => {
        const normalized = normalizeCompanyName(companyName);
        expect(normalized).toBeTruthy();
      });
    });

    it('should handle acronyms', () => {
      COMPANY_EDGE_CASES.ACRONYMS.forEach((companyName) => {
        const normalized = normalizeCompanyName(companyName);
        expect(normalized.length).toBeGreaterThan(1);
      });
    });

    it('should handle very long company names', () => {
      COMPANY_EDGE_CASES.LONG_NAMES.forEach((companyName) => {
        const normalized = normalizeCompanyName(companyName);
        expect(normalized.length).toBeLessThan(companyName.length);
      });
    });
  });

  describe('Integration with IntelligenceService', () => {
    it('should extract companies from contact and create entities', async () => {
      const contact = createContactWithCompanyMention('Google', 'job_title');

      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: [
          {
            type: 'Company',
            name: 'Google',
            properties: { company_name: 'Google' },
            confidence: 0.9,
          },
        ],
      });

      mockHTMLParserService.cleanForLLM.mockResolvedValue({
        success: true,
        data: `${contact.first_name} ${contact.last_name} - ${contact.job_title}`,
      });

      const result = await intelligenceService.extractEntities({
        text: `${contact.first_name} ${contact.last_name} - ${contact.job_title}`,
        entity_types: ['Company'],
        use_llm: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      const companies = result.data!.filter((e) => e.type === 'Company');
      expect(companies.length).toBeGreaterThan(0);
      expect(companies.some((c) => c.name.includes('Google'))).toBe(true);
    });

    it('should handle multiple company mentions in bio', async () => {
      const bio = COMPANY_EXTRACTION_TEST_DATA.MULTIPLE_COMPANIES.contact.bio;

      mockTransformersService.extractEntitiesWithLLM.mockResolvedValue({
        success: true,
        data: COMPANY_EXTRACTION_TEST_DATA.MULTIPLE_COMPANIES.expectedCompanies.map((name) => ({
          type: 'Company',
          name,
          properties: { company_name: name },
          confidence: 0.85,
        })),
      });

      const result = await intelligenceService.extractEntities({
        text: bio,
        entity_types: ['Company'],
        use_llm: true,
      });

      expect(result.success).toBe(true);
      const companies = result.data!.filter((e) => e.type === 'Company');
      expect(companies.length).toBe(
        COMPANY_EXTRACTION_TEST_DATA.MULTIPLE_COMPANIES.expectedCompanies.length
      );
    });
  });

  describe('Performance - Batch Company Extraction', () => {
    it('should handle batch extraction efficiently', async () => {
      const contacts = Array.from({ length: 100 }, (_, i) =>
        createContactWithCompanyMention(`Company ${i}`, 'job_title')
      );

      const startTime = performance.now();

      // Simulate batch extraction
      for (const contact of contacts.slice(0, 10)) {
        // Test only 10 for speed
        await intelligenceService.extractEntities({
          text: `${contact.first_name} ${contact.job_title}`,
          entity_types: ['Company'],
          use_llm: false, // Use regex-based for speed
        });
      }

      const endTime = performance.now();
      const duration = endTime - startTime;

      expect(duration).toBeLessThan(5000); // Should complete in under 5 seconds
    });
  });
});

// ============================================================================
// Helper Functions (these would normally be in the service)
// ============================================================================

function extractCompanyFromJobTitle(jobTitle: string): string | null {
  const patterns = [
    /at\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp|Co|Corporation|Ltd)?\.?)/i,
    /@\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp|Co|Corporation|Ltd)?\.?)/i,
    /for\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp|Co|Corporation|Ltd)?\.?)/i,
    /-\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp|Co|Corporation|Ltd)?\.?)/i,
    /^([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp|Co|Corporation|Ltd)?\.?),/i,
  ];

  for (const pattern of patterns) {
    const match = jobTitle.match(pattern);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  return null;
}

function extractCompaniesFromText(text: string): string[] {
  const companies: string[] = [];
  const patterns = [
    /work(?:s|ed)?\s+at\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp)?\.?)/gi,
    /(?:founded|co-founded)\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp)?\.?)/gi,
    /previously\s+(?:at|with)\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp)?\.?)/gi,
    /employee\s+(?:at|of)\s+([A-Z][A-Za-z0-9\s&.'-]+(?:Inc|LLC|Corp)?\.?)/gi,
  ];

  patterns.forEach((pattern) => {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match[1]) {
        companies.push(match[1].trim());
      }
    }
  });

  return [...new Set(companies)]; // Remove duplicates
}

function normalizeCompanyName(name: string): string {
  let normalized = name.trim();

  // Remove common suffixes
  const suffixes = [
    /,?\s*Inc\.?$/i,
    /,?\s*LLC\.?$/i,
    /,?\s*Corp\.?$/i,
    /,?\s*Corporation$/i,
    /,?\s*Co\.?$/i,
    /,?\s*Ltd\.?$/i,
    /,?\s*Limited$/i,
    /,?\s*&\s*Co\.?$/i,
    /,?\s*S\.A\.?$/i,
    /,?\s*AG$/i,
    /,?\s*SE$/i,
  ];

  suffixes.forEach((suffix) => {
    normalized = normalized.replace(suffix, '');
  });

  return normalized.trim();
}

async function findOrCreateCompany(
  companyName: string,
  entityService: any,
  searchService: any,
  similarityThreshold: number = 0.85
): Promise<any> {
  const normalized = normalizeCompanyName(companyName);

  // Search for existing companies
  const searchResult = await searchService.search({
    query: normalized,
    entity_types: ['Company'],
    limit: 5,
  });

  if (searchResult.success && searchResult.data && searchResult.data.length > 0) {
    const bestMatch = searchResult.data[0];
    if (bestMatch.similarity >= similarityThreshold) {
      return {
        success: true,
        data: { ...bestMatch.entity, isNew: false, similarity: bestMatch.similarity },
      };
    }
  }

  // Create new company
  const newCompany = await entityService.createEntity('Company', {
    company_name: normalized,
    name: normalized,
  });

  return {
    success: newCompany.success,
    data: { ...newCompany.data, isNew: true, similarity: 1.0 },
  };
}

function calculateCompanySimilarity(name1: string, name2: string): number {
  const normalized1 = normalizeCompanyName(name1).toLowerCase();
  const normalized2 = normalizeCompanyName(name2).toLowerCase();

  // Exact match
  if (normalized1 === normalized2) return 1.0;

  // Jaccard similarity
  const words1 = new Set(normalized1.split(/\s+/));
  const words2 = new Set(normalized2.split(/\s+/));

  const intersection = new Set([...words1].filter((w) => words2.has(w)));
  const union = new Set([...words1, ...words2]);

  return union.size > 0 ? intersection.size / union.size : 0;
}
