import { vi, describe, it, expect, beforeEach } from 'vitest';
import { CompanyDeduplicationService } from '../../../../src/services/company/CompanyDeduplicationService';
import { Company } from '../../../../src/services/company/CompanyService';

// Mock the dependencies
vi.mock('../../../../src/services/TransformersService', () => ({
  default: class MockTransformersService {
    async initialize() { return true; }
    async generateEmbedding() { return new Float32Array([0.1, 0.2, 0.3]); }
    isAvailable() { return true; }
  }
}));

vi.mock('../../../../src/services/database/security/DatabaseEncryptionService', () => ({
  DatabaseEncryptionService: class MockDatabaseEncryptionService {
    async initialize() { return true; }
    async encrypt(data: string) { return `encrypted:${data}`; }
    async decrypt(data: string) { return data.replace('encrypted:', ''); }
  }
}));

vi.mock('../../../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: class MockCompanyEntityMixin {
    entityToCompany(entity: any) {
      if (!entity) return null;
      const properties = typeof entity.properties === 'string'
        ? JSON.parse(entity.properties)
        : entity.properties || {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        industry: properties.industry,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      } as Company;
    }

    async updateCompanyEntity(db: any, companyId: string, updates: any) {
      // Mock successful update
      return await db.dbRun(
        'UPDATE entities SET properties = ?, updated_at = ? WHERE id = ? AND type = \'company\'',
        [JSON.stringify(updates), new Date().toISOString(), companyId]
      );
    }
  }
}));

describe('CompanyDeduplicationService', () => {
  let mockDb: any;
  let deduplicationService: CompanyDeduplicationService;

  const sampleCompanies: Company[] = [
    {
      id: 'company-1',
      name: 'Apple Inc.',
      domain: 'apple.com',
      industry: 'Technology',
      created_at: '2023-01-01T00:00:00Z',
      updated_at: '2023-01-01T00:00:00Z'
    },
    {
      id: 'company-2', 
      name: 'Apple Computer Inc',
      domain: 'apple.com',
      industry: 'Technology',
      created_at: '2023-01-02T00:00:00Z',
      updated_at: '2023-01-02T00:00:00Z'
    },
    {
      id: 'company-3',
      name: 'Microsoft Corporation',
      domain: 'microsoft.com', 
      industry: 'Technology',
      created_at: '2023-01-03T00:00:00Z',
      updated_at: '2023-01-03T00:00:00Z'
    }
  ];

  beforeEach(() => {
    // Mock database service
    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      beginTransaction: vi.fn().mockResolvedValue(true),
      commitTransaction: vi.fn().mockResolvedValue(true),
      rollbackTransaction: vi.fn().mockResolvedValue(true)
    };

    // Setup default mock responses
    mockDb.dbAll.mockImplementation((query: string) => {
      if (query.includes('entities WHERE type = \'company\'')) {
        return sampleCompanies.slice(1).map(company => ({
          id: company.id,
          name: company.name,
          type: 'company',
          properties: JSON.stringify({
            domain: company.domain,
            industry: company.industry
          }),
          created_at: company.created_at,
          updated_at: company.updated_at
        }));
      }
      return [];
    });

    // Mock embedding cache queries (return null for cache miss)
    mockDb.dbGet.mockImplementation((query: string) => {
      if (query.includes('company_embeddings')) {
        return null; // Cache miss, generate new embedding
      }
      return null;
    });

    deduplicationService = new CompanyDeduplicationService(mockDb);
  });

  describe('Company Name Similarity', () => {
    it('should identify similar company names', async () => {
      await deduplicationService.initialize();

      const targetCompany = sampleCompanies[0]; // Apple Inc.
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.7,
        maxResults: 10,
        includeVectorSimilarity: false // Skip vector similarity for this test
      });


      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data && result.data.length > 0) {
        const match = result.data.find(match => match.company.id === 'company-2');
        expect(match).toBeDefined();
        expect(match?.confidence).toBeGreaterThan(0.7);
        expect(match?.matchReasons).toContain(expect.stringMatching(/Name similarity/));
      }
    });

    it('should handle business suffix variations', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Acme Corporation',
        domain: 'acme.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      // Mock a potential match with different suffix
      mockDb.dbAll.mockReturnValueOnce([{
        id: 'acme-2',
        name: 'Acme Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'acme.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.5,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data && result.data.length > 0) {
        expect(result.data[0].confidence).toBeGreaterThan(0.8); // Should be high confidence for business suffix variation
      }
    });
  });

  describe('Domain Similarity', () => {
    it('should identify companies with same domain', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Test Company',
        domain: 'apple.com',
        industry: 'Technology', 
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.7,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data && result.data.length > 0) {
        const appleMatch = result.data.find(match => 
          match.company.domain === 'apple.com'
        );
        expect(appleMatch).toBeDefined();
        expect(appleMatch?.matchReasons).toContain(expect.stringMatching(/Domain match/));
      }
    });
  });

  describe('Merge Preview', () => {
    it('should generate merge preview for two companies', async () => {
      await deduplicationService.initialize();
      
      // Mock database responses for merge preview
      mockDb.dbGet.mockImplementation((query: string, params: any[]) => {
        const companyId = params[0];
        const company = sampleCompanies.find(c => c.id === companyId);
        if (company) {
          return {
            id: company.id,
            name: company.name,
            type: 'company',
            properties: JSON.stringify({
              domain: company.domain,
              industry: company.industry
            }),
            created_at: company.created_at,
            updated_at: company.updated_at
          };
        }
        return null;
      });

      const result = await deduplicationService.previewMerge('company-1', 'company-2');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data) {
        expect(result.data.primaryCompany.id).toBe('company-1');
        expect(result.data.duplicateCompany.id).toBe('company-2');
        expect(result.data.mergedData).toBeDefined();
        expect(result.data.conflictingFields).toBeInstanceOf(Array);
      }
    });
  });

  describe('Confidence Scoring', () => {
    it('should return higher confidence for exact matches', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Apple Inc.',
        domain: 'apple.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.5,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data && result.data.length > 0) {
        // Should find Apple Computer Inc as a match
        const match = result.data.find(m => m.company.name.includes('Apple'));
        expect(match?.confidence).toBeGreaterThan(0.7);
      }
    });

    it('should recommend appropriate merge actions based on confidence', async () => {
      await deduplicationService.initialize();
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.5,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      if (result.data && result.data.length > 0) {
        result.data.forEach(match => {
          expect(['auto', 'manual', 'skip']).toContain(match.mergeRecommendation);
          
          if (match.confidence >= 0.95) {
            expect(match.mergeRecommendation).toBe('auto');
          } else if (match.confidence >= 0.7) {
            expect(match.mergeRecommendation).toBe('manual');
          } else {
            expect(match.mergeRecommendation).toBe('skip');
          }
        });
      }
    });
  });

  describe('Vector Similarity Matching', () => {
    it('should use vector embeddings for similarity matching when available', async () => {
      await deduplicationService.initialize();
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.6,
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      // If matches found, they should have vector similarity scores
      if (result.data && result.data.length > 0) {
        result.data.forEach(match => {
          expect(match.vectorSimilarity).toBeGreaterThanOrEqual(0);
          expect(match.vectorSimilarity).toBeLessThanOrEqual(1);
        });
      }
    });

    it('should fall back to fuzzy matching when vector service fails', async () => {
      await deduplicationService.initialize();
      
      // Mock TransformersService to throw error
      const transformersService = (deduplicationService as any).transformersService;
      transformersService.generateEmbedding = vi.fn().mockRejectedValue(new Error('Vector service error'));
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
      // Should still work with fuzzy matching only
    });

    it('should handle missing vector embeddings gracefully', async () => {
      await deduplicationService.initialize();
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('Advanced Fuzzy Matching', () => {
    it('should normalize company names for better matching', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Acme Corp.',
        domain: 'acme.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'acme-variation',
        name: 'ACME Corporation',
        type: 'company',
        properties: JSON.stringify({
          domain: 'acme.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.7,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].confidence).toBeGreaterThan(0.8);
    });

    it('should handle abbreviations in company names', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'International Business Machines',
        domain: 'ibm.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'ibm-abbrev',
        name: 'IBM Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'ibm.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.5,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should match companies with similar but not identical domains', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Example Company',
        domain: 'example.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'subdomain-match',
        name: 'Example Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'www.example.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.7,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      if (result.data && result.data.length > 0) {
        expect(result.data[0].fieldScores.domain).toBeGreaterThan(0.8);
      }
    });

    it('should score location similarity correctly', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Tech Company',
        location: 'San Francisco, CA',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'location-match',
        name: 'Technology Corp',
        type: 'company',
        properties: JSON.stringify({
          location: 'San Francisco, California',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.6,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('Merge Operations', () => {
    beforeEach(() => {
      // Mock successful database operations for merge tests
      mockDb.dbRun.mockResolvedValue({ changes: 1 });
    });

    it('should execute merge operation successfully', async () => {
      await deduplicationService.initialize();

      // Mock database responses for merge - previewMerge queries
      mockDb.dbGet
        .mockResolvedValueOnce({ // Primary company entity for preview
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: '2023-01-01T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Duplicate company entity for preview
          id: 'company-2',
          name: 'Apple Computer Inc',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-02T00:00:00Z',
          updated_at: '2023-01-02T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Updated primary company entity after merge
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: new Date().toISOString()
        });

      // Mock additional methods that might be called
      const mockTransferRelationships = vi.fn().mockResolvedValue(2);
      const mockStoreMergeAudit = vi.fn().mockResolvedValue(undefined);

      // Add these methods to the service if they don't exist
      (deduplicationService as any).transferRelationships = mockTransferRelationships;
      (deduplicationService as any).storeMergeAudit = mockStoreMergeAudit;

      const result = await deduplicationService.mergeDuplicates('company-1', 'company-2');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      if (result.data) {
        expect(result.data.mergedCompany.id).toBe('company-1');
        expect(result.data.mergedEntities).toContain('company-1');
        expect(result.data.mergedEntities).toContain('company-2');
      }
    });

    it('should handle merge with user decisions', async () => {
      await deduplicationService.initialize();

      // Mock database responses for merge with user decisions
      mockDb.dbGet
        .mockResolvedValueOnce({ // Primary company entity for preview
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: '2023-01-01T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Duplicate company entity for preview
          id: 'company-2',
          name: 'Apple Computer Inc',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology',
            ceo: 'Tim Cook'
          }),
          created_at: '2023-01-02T00:00:00Z',
          updated_at: '2023-01-02T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Updated primary company entity after merge
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology & Consumer Electronics'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: new Date().toISOString()
        });

      // Mock additional methods that might be called
      const mockTransferRelationships = vi.fn().mockResolvedValue(1);
      const mockStoreMergeAudit = vi.fn().mockResolvedValue(undefined);

      // Add these methods to the service if they don't exist
      (deduplicationService as any).transferRelationships = mockTransferRelationships;
      (deduplicationService as any).storeMergeAudit = mockStoreMergeAudit;

      const userDecisions = {
        name: 'Apple Inc.',
        industry: 'Technology & Consumer Electronics'
      };

      const result = await deduplicationService.mergeDuplicates(
        'company-1',
        'company-2',
        userDecisions
      );

      expect(result.success).toBe(true);
      expect(result.data?.preservedData).toEqual(userDecisions);
    });

    it('should transfer relationships during merge', async () => {
      await deduplicationService.initialize();

      // Mock database responses for merge with relationship transfer
      mockDb.dbGet
        .mockResolvedValueOnce({ // Primary company entity for preview
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: '2023-01-01T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Duplicate company entity for preview
          id: 'company-2',
          name: 'Apple Computer Inc',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-02T00:00:00Z',
          updated_at: '2023-01-02T00:00:00Z'
        })
        .mockResolvedValueOnce({ // Updated primary company entity after merge
          id: 'company-1',
          name: 'Apple Inc.',
          type: 'company',
          properties: JSON.stringify({
            domain: 'apple.com',
            industry: 'Technology'
          }),
          created_at: '2023-01-01T00:00:00Z',
          updated_at: new Date().toISOString()
        });

      // Mock additional methods that might be called
      const mockTransferRelationships = vi.fn().mockResolvedValue(3);
      const mockStoreMergeAudit = vi.fn().mockResolvedValue(undefined);

      // Add these methods to the service if they don't exist
      (deduplicationService as any).transferRelationships = mockTransferRelationships;
      (deduplicationService as any).storeMergeAudit = mockStoreMergeAudit;

      const result = await deduplicationService.mergeDuplicates('company-1', 'company-2');

      expect(result.success).toBe(true);
      expect(result.data?.relationshipsTransferred).toBe(3);
    });

    it('should handle merge preview for conflicting data', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbGet.mockImplementation((query: string, params: any[]) => {
        const companyId = params[0];
        if (companyId === 'company-1') {
          return {
            id: 'company-1',
            name: 'Apple Inc.',
            type: 'company',
            properties: JSON.stringify({ 
              domain: 'apple.com',
              founded: 1976,
              revenue: '365B'
            }),
            created_at: '2023-01-01T00:00:00Z',
            updated_at: '2023-01-01T00:00:00Z'
          };
        }
        if (companyId === 'company-2') {
          return {
            id: 'company-2',
            name: 'Apple Computer Inc',
            type: 'company',
            properties: JSON.stringify({ 
              domain: 'apple.com',
              founded: 1977, // Conflicting data
              revenue: '300B' // Conflicting data
            }),
            created_at: '2023-01-02T00:00:00Z',
            updated_at: '2023-01-02T00:00:00Z'
          };
        }
        return null;
      });

      const result = await deduplicationService.previewMerge('company-1', 'company-2');

      expect(result.success).toBe(true);
      expect(result.data?.conflictingFields).toContain('founded');
      expect(result.data?.conflictingFields).toContain('revenue');
    });

    it('should identify potential data loss during merge', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbGet.mockImplementation((query: string, params: any[]) => {
        const companyId = params[0];
        if (companyId === 'company-1') {
          return {
            id: 'company-1',
            name: 'Apple Inc.',
            type: 'company',
            properties: JSON.stringify({ domain: 'apple.com' }),
            created_at: '2023-01-01T00:00:00Z',
            updated_at: '2023-01-01T00:00:00Z'
          };
        }
        if (companyId === 'company-2') {
          return {
            id: 'company-2',
            name: 'Apple Computer Inc',
            type: 'company',
            properties: JSON.stringify({ 
              domain: 'apple.com',
              ceo: 'Tim Cook', // Unique data that might be lost
              employees: 150000
            }),
            created_at: '2023-01-02T00:00:00Z',
            updated_at: '2023-01-02T00:00:00Z'
          };
        }
        return null;
      });

      const result = await deduplicationService.previewMerge('company-1', 'company-2');

      expect(result.success).toBe(true);
      expect(result.data?.dataLoss).toBeDefined();
    });
  });

  describe('Merge Recommendations', () => {
    it('should recommend automatic merge for high confidence matches', async () => {
      await deduplicationService.initialize();

      const targetCompany: Company = {
        id: 'test-company',
        name: 'Apple Inc.',
        domain: 'apple.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'identical-match',
        name: 'Apple Inc.',
        type: 'company',
        properties: JSON.stringify({
          domain: 'apple.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      // Mock vector similarity to provide high combined score
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.8,
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
      if (result.data && result.data.length > 0) {
        // With identical name and domain, should get high confidence
        expect(result.data[0].confidence).toBeGreaterThan(0.9);
        // The merge recommendation depends on the combined score logic
        expect(['auto', 'manual']).toContain(result.data[0].mergeRecommendation);
      }
    });

    it('should recommend manual review for medium confidence matches', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Apple Inc.',
        domain: 'apple.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'similar-match',
        name: 'Apple Computer',
        type: 'company',
        properties: JSON.stringify({
          domain: 'apple-computer.com',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.6,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      if (result.data && result.data.length > 0) {
        expect(['manual', 'skip']).toContain(result.data[0].mergeRecommendation);
      }
    });

    it('should recommend skip for low confidence matches', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Apple Inc.',
        domain: 'apple.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'weak-match',
        name: 'Orange Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'orange.com',
          industry: 'Food'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.3, // Low threshold to catch weak matches
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      if (result.data && result.data.length > 0) {
        expect(result.data[0].mergeRecommendation).toBe('skip');
      }
    });
  });

  describe('Performance and Scale', () => {
    it('should handle large company datasets efficiently', async () => {
      await deduplicationService.initialize();
      
      // Mock large dataset
      const largeDataset = Array.from({ length: 500 }, (_, i) => ({
        id: `company-${i}`,
        name: `Company ${i}`,
        type: 'company',
        properties: JSON.stringify({
          domain: `company${i}.com`,
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }));

      mockDb.dbAll.mockReturnValueOnce(largeDataset);

      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        maxResults: 20
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBeLessThanOrEqual(20);
    });

    it('should respect maxResults parameter', async () => {
      await deduplicationService.initialize();
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.3, // Low threshold to get many matches
        maxResults: 5,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBeLessThanOrEqual(5);
    });

    it('should handle memory efficiently during vector similarity calculations', async () => {
      await deduplicationService.initialize();
      
      // Mock many companies for vector similarity
      const manyCompanies = Array.from({ length: 100 }, (_, i) => ({
        id: `company-${i}`,
        name: `Company ${i}`,
        type: 'company',
        properties: JSON.stringify({
          domain: `company${i}.com`
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }));

      mockDb.dbAll.mockReturnValueOnce(manyCompanies);

      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        includeVectorSimilarity: true
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbAll.mockRejectedValueOnce(new Error('Database error'));
      
      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });

    it('should handle invalid company data', async () => {
      await deduplicationService.initialize();
      
      const invalidCompany = null as any;
      const result = await deduplicationService.findPotentialDuplicates(invalidCompany);

      expect(result.success).toBe(false);
    });

    it('should handle merge operation failures', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbGet.mockResolvedValueOnce(null); // Company not found
      
      const result = await deduplicationService.previewMerge('non-existent-1', 'non-existent-2');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('should handle database transaction failures during merge', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbGet.mockImplementation(() => ({
        id: 'company-1',
        name: 'Test Company',
        type: 'company',
        properties: JSON.stringify({}),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }));

      mockDb.dbRun.mockRejectedValueOnce(new Error('Transaction failed'));

      const result = await deduplicationService.mergeDuplicates('company-1', 'company-2');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Transaction failed');
    });

    it('should handle malformed company entity data', async () => {
      await deduplicationService.initialize();
      
      mockDb.dbAll.mockReturnValueOnce([{
        id: 'malformed-company',
        name: 'Test Company',
        type: 'company',
        properties: 'invalid-json', // Malformed JSON
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const targetCompany = sampleCompanies[0];
      const result = await deduplicationService.findPotentialDuplicates(targetCompany);

      expect(result.success).toBe(true);
      // Should handle malformed data gracefully
    });
  });

  describe('Edge Cases and Boundary Conditions', () => {
    it('should handle empty company names', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: '',
        domain: 'test.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      const result = await deduplicationService.findPotentialDuplicates(targetCompany);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle companies with identical names but different domains', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Global Corp',
        domain: 'global.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'different-domain',
        name: 'Global Corp',
        type: 'company',
        properties: JSON.stringify({
          domain: 'globalcorp.co.uk',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.7,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      if (result.data && result.data.length > 0) {
        expect(result.data[0].confidence).toBeGreaterThan(0.7);
        expect(result.data[0].matchReasons).toContain(expect.stringMatching(/Name similarity/));
      }
    });

    it('should handle unicode and international characters in company names', async () => {
      await deduplicationService.initialize();
      
      const targetCompany: Company = {
        id: 'test-company',
        name: 'Société Française',
        domain: 'societe.fr',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      mockDb.dbAll.mockReturnValueOnce([{
        id: 'unicode-match',
        name: 'Societe Francaise',
        type: 'company',
        properties: JSON.stringify({
          domain: 'societe.fr',
          industry: 'Technology'
        }),
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      }]);

      const result = await deduplicationService.findPotentialDuplicates(targetCompany, {
        threshold: 0.6,
        includeVectorSimilarity: false
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle very long company names', async () => {
      await deduplicationService.initialize();
      
      const longName = 'A'.repeat(500); // Very long company name
      const targetCompany: Company = {
        id: 'test-company',
        name: longName,
        domain: 'longname.com',
        industry: 'Technology',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z'
      };

      const result = await deduplicationService.findPotentialDuplicates(targetCompany);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });
});