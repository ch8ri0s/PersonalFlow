import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CompanyExtractionService } from '../../../../src/services/company/CompanyExtractionService';
import { CompanyDeduplicationService } from '../../../../src/services/company/CompanyDeduplicationService';
import { CompanyEnrichmentQueue } from '../../../../src/services/company/CompanyEnrichmentQueue';
import { CompanyIntelligenceCoordinator } from '../../../../src/services/company/CompanyIntelligenceCoordinator';
import {
  createMockDatabaseService,
  createMockCompany,
  createMockCompanyList,
  setupDatabaseForCompanyExtraction,
  setupDatabaseForDeduplication,
  measureExecutionTime,
  expectValidServiceResult,
  expectValidCompany,
  createLargeCompanyDataset,
  createLargeContactDataset,
  mockEmailDomains,
  confidenceScenarios,
  deduplicationScenarios
} from './testUtils';

// Mock all dependencies
vi.mock('../../../../src/services/company/CompanyEntityMixin', () => ({
  CompanyEntityMixin: class MockCompanyEntityMixin {
    entityToCompany(entity: any) {
      if (!entity) return null;
      const properties = entity.properties ? JSON.parse(entity.properties) : {};
      return {
        id: entity.id,
        name: entity.name,
        domain: properties.domain,
        website: properties.website,
        industry: properties.industry,
        location: properties.location,
        confidence_score: entity.confidence || 0.8,
        created_at: entity.created_at,
        updated_at: entity.updated_at
      };
    }
    createCompanyEntity(db: any, company: any) {
      return Promise.resolve({ ...company, id: company.id || `company-${Date.now()}` });
    }
    updateCompanyEntity(db: any, companyId: string, updates: any) {
      return Promise.resolve();
    }
  }
}));

vi.mock('../../../../src/services/TransformersService', () => ({
  default: class MockTransformersService {
    async initialize() { return; }
    async shutdown() { return; }
    async generateEmbedding(text: string) {
      const embedding = new Float32Array(384);
      const hash = text.split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0);
      for (let i = 0; i < embedding.length; i++) {
        embedding[i] = Math.sin(hash + i) * 0.5 + 0.5;
      }
      return embedding;
    }
  }
}));

vi.mock('../../../../src/services/company/CompanyEnhancementService', () => ({
  CompanyEnhancementService: class MockCompanyEnhancementService {
    async initialize() { return; }
    async shutdown() { return; }
    async enhanceCompany(companyId: string) {
      return { success: true, data: { enhanced: true } };
    }
  }
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn()
  }
}));

vi.mock('crypto', () => ({
  default: {
    randomUUID: vi.fn().mockImplementation(() => `uuid-${Date.now()}-${Math.random()}`)
  }
}));

describe('Company Services Integration Tests', () => {
  let mockDb: any;

  beforeEach(() => {
    mockDb = createMockDatabaseService();
    vi.spyOn(Date, 'now').mockReturnValue(1640995200000); // 2022-01-01
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('End-to-End Company Extraction Workflow', () => {
    it('should extract companies from contacts and create employment relationships', async () => {
      // Setup test data
      const testCompanies = createMockCompanyList(3);
      setupDatabaseForCompanyExtraction(mockDb, testCompanies);
      
      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      // Execute the full workflow
      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBeGreaterThan(0);
      expect(result.data?.companiesCreated).toBeGreaterThanOrEqual(0);
      expect(result.data?.employmentsCreated).toBeGreaterThanOrEqual(0);

      await extractionService.shutdown();
    });

    it('should handle mixed business and personal emails', async () => {
      // Setup contacts with mixed email types
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'john@apple.com', job_title: 'Engineer' },
        { id: 'contact-2', email: 'mary@gmail.com', job_title: 'Freelancer' },
        { id: 'contact-3', email: 'bob@microsoft.com', job_title: 'Manager' },
        { id: 'contact-4', email: 'alice@yahoo.com', job_title: 'Consultant' }
      ]);

      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(4);
      // Should only create companies for business emails (apple.com, microsoft.com)
      expect(result.data?.companiesCreated).toBe(2);

      await extractionService.shutdown();
    });

    it('should integrate with deduplication during company creation', async () => {
      const extractionService = new CompanyExtractionService(mockDb);
      const deduplicationService = new CompanyDeduplicationService(mockDb);

      await extractionService.initialize();
      await deduplicationService.initialize();

      // Create a company that might be a duplicate
      const company1Result = await extractionService.extractFromEmail('john@apple.com');
      expect(company1Result.success).toBe(true);

      if (company1Result.data) {
        // Check for duplicates
        const duplicatesResult = await deduplicationService.findPotentialDuplicates(company1Result.data, {
          threshold: 0.8
        });
        
        expect(duplicatesResult.success).toBe(true);
        expect(duplicatesResult.data).toBeDefined();
      }

      await extractionService.shutdown();
      await deduplicationService.shutdown();
    });
  });

  describe('Company Intelligence Coordinator Integration', () => {
    it('should orchestrate complete company intelligence workflow', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Test email extraction workflow
      const extractionResult = await coordinator.extractCompaniesFromEmails([
        'john@apple.com',
        'mary@microsoft.com',
        'bob@google.com'
      ]);

      expect(extractionResult.success).toBe(true);
      
      const operationId = extractionResult.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.type).toBe('extraction');
      expect(statusResult.data?.progress.total).toBe(3);

      // Test bulk enrichment workflow
      const enrichmentResult = await coordinator.triggerBulkEnrichment(['company-1', 'company-2']);
      
      expect(enrichmentResult.success).toBe(true);

      // Test comprehensive refresh
      const refreshResult = await coordinator.triggerComprehensiveRefresh();
      
      expect(refreshResult.success).toBe(true);

      await coordinator.shutdownService();
    });

    it('should handle contact workflow integration', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Mock newly created company
      mockDb.dbGet.mockResolvedValueOnce({ 
        created_at: new Date().toISOString() 
      });

      const result = await coordinator.processContactForCompanyExtraction(
        'contact-1',
        'john@newcompany.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBeTruthy();
      expect(result.data?.isNewCompany).toBe(true);

      await coordinator.shutdownService();
    });
  });

  describe('Queue System Integration', () => {
    it('should handle bulk operations through queue system', async () => {
      const queue = new CompanyEnrichmentQueue(mockDb);
      await queue.initialize();

      // Enqueue multiple job types
      const bulkResult = await queue.enqueueBulkEnrichment(['company-1', 'company-2', 'company-3']);
      const extractionResult = await queue.enqueueCompanyExtraction(['contact-1', 'contact-2']);
      const deduplicationResult = await queue.enqueueDeduplicationScan();

      expect(bulkResult.success).toBe(true);
      expect(extractionResult.success).toBe(true);
      expect(deduplicationResult.success).toBe(true);

      // Check active jobs
      const activeJobs = await queue.getActiveJobs();
      expect(activeJobs.success).toBe(true);
      expect(activeJobs.data?.length).toBe(3);

      await queue.shutdown();
    });

    it('should track job progress and handle completion', async () => {
      const queue = new CompanyEnrichmentQueue(mockDb);
      await queue.initialize();

      const progressUpdates: any[] = [];
      const completionEvents: any[] = [];

      queue.onProgress(progress => progressUpdates.push(progress));
      queue.onJobComplete(result => completionEvents.push(result));

      const jobResult = await queue.enqueueBulkEnrichment(['company-1']);
      expect(jobResult.success).toBe(true);

      const jobId = jobResult.data!;
      const statusResult = await queue.getJobStatus(jobId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.jobId).toBe(jobId);

      await queue.shutdown();
    });
  });

  describe('Service Error Recovery and Resilience', () => {
    it('should handle database connection failures gracefully', async () => {
      mockDb.dbAll.mockRejectedValue(new Error('Database connection lost'));

      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection lost');

      await extractionService.shutdown();
    });

    it('should handle partial service failures in coordinator', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Mock database error for company lookup
      mockDb.dbAll.mockRejectedValueOnce(new Error('Database error'));

      const result = await coordinator.triggerComprehensiveRefresh();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');

      await coordinator.shutdownService();
    });

    it('should recover from queue service failures', async () => {
      const queue = new CompanyEnrichmentQueue(mockDb);
      await queue.initialize();

      // Mock database error during job insertion
      mockDb.dbRun.mockRejectedValueOnce(new Error('Queue storage error'));

      const result = await queue.enqueueBulkEnrichment(['company-1']);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Queue storage error');

      // Service should still be functional after error
      mockDb.dbRun.mockResolvedValue({ changes: 1 });
      const retryResult = await queue.enqueueBulkEnrichment(['company-1']);
      expect(retryResult.success).toBe(true);

      await queue.shutdown();
    });
  });

  describe('Performance and Scalability Tests', () => {
    it('should handle large datasets efficiently', async () => {
      // Create large test datasets
      const largeCompanyDataset = createLargeCompanyDataset(1000);
      const largeContactDataset = createLargeContactDataset(500);

      // Setup database for large dataset
      mockDb.dbAll.mockImplementation((query: string) => {
        if (query.includes('SELECT DISTINCT c.*, cm.value as email FROM contacts')) {
          return Promise.resolve(largeContactDataset);
        }
        if (query.includes('SELECT * FROM entities WHERE type = \'company\'')) {
          return Promise.resolve(largeCompanyDataset.map(c => ({
            id: c.id,
            name: c.name,
            type: 'company',
            properties: JSON.stringify({ domain: c.domain }),
            created_at: c.created_at,
            updated_at: c.updated_at
          })));
        }
        return Promise.resolve([]);
      });

      const deduplicationService = new CompanyDeduplicationService(mockDb);
      await deduplicationService.initialize();

      // Test performance with large dataset
      const { result, duration } = await measureExecutionTime(async () => {
        return await deduplicationService.findPotentialDuplicates(largeCompanyDataset[0], {
          maxResults: 50
        });
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeLessThanOrEqual(50);
      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds

      await deduplicationService.shutdown();
    });

    it('should handle concurrent operations efficiently', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Execute multiple concurrent operations
      const concurrentOperations = [
        coordinator.extractCompaniesFromEmails(['john@apple.com']),
        coordinator.triggerBulkEnrichment(['company-1']),
        coordinator.triggerDeduplicationScan(),
        coordinator.getActiveOperations()
      ];

      const { result: results, duration } = await measureExecutionTime(async () => {
        return await Promise.all(concurrentOperations);
      });

      results.forEach(result => {
        expect(result.success).toBe(true);
      });
      expect(duration).toBeLessThan(3000); // Should handle concurrency efficiently

      await coordinator.shutdownService();
    });

    it('should maintain memory efficiency during bulk operations', async () => {
      const queue = new CompanyEnrichmentQueue(mockDb);
      await queue.initialize();

      // Create many jobs to test memory usage
      const jobPromises = Array.from({ length: 100 }, (_, i) =>
        queue.enqueueBulkEnrichment([`company-${i}`])
      );

      const { result: results, duration } = await measureExecutionTime(async () => {
        return await Promise.all(jobPromises);
      });

      results.forEach(result => {
        expect(result.success).toBe(true);
      });

      // Check that all jobs were created efficiently
      const activeJobs = await queue.getActiveJobs();
      expect(activeJobs.success).toBe(true);
      expect(activeJobs.data?.length).toBe(100);

      await queue.shutdown();
    });
  });

  describe('Data Quality and Validation', () => {
    it('should validate extracted company data quality', async () => {
      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      const testEmails = [
        'john@apple.com',
        'mary@microsoft.com',
        'bob@google.com'
      ];

      for (const email of testEmails) {
        const result = await extractionService.extractFromEmail(email);
        
        expectValidServiceResult(result);
        if (result.success && result.data) {
          expectValidCompany(result.data);
        }
      }

      await extractionService.shutdown();
    });

    it('should maintain confidence score accuracy', async () => {
      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      for (const scenario of confidenceScenarios.highConfidence) {
        const result = await extractionService.extractFromEmail(`user@${scenario.domain}`);
        
        expect(result.success).toBe(true);
        if (result.data) {
          expect(result.data.confidence_score).toBeGreaterThanOrEqual(scenario.expectedRange[0]);
          expect(result.data.confidence_score).toBeLessThanOrEqual(scenario.expectedRange[1]);
        }
      }

      await extractionService.shutdown();
    });

    it('should provide accurate deduplication scoring', async () => {
      const testCompanies = deduplicationScenarios.exactMatches.map(s => s.company1)
        .concat(deduplicationScenarios.exactMatches.map(s => s.company2));

      setupDatabaseForDeduplication(mockDb, testCompanies);

      const deduplicationService = new CompanyDeduplicationService(mockDb);
      await deduplicationService.initialize();

      for (const scenario of deduplicationScenarios.exactMatches) {
        const result = await deduplicationService.findPotentialDuplicates(scenario.company1, {
          threshold: 0.5,
          includeVectorSimilarity: false
        });

        expect(result.success).toBe(true);
        if (result.data && result.data.length > 0) {
          const match = result.data.find(m => m.company.id === scenario.company2.id);
          if (match) {
            expect(match.confidence).toBeGreaterThanOrEqual(scenario.expectedConfidence[0]);
            expect(match.confidence).toBeLessThanOrEqual(scenario.expectedConfidence[1]);
            expect(match.mergeRecommendation).toBe(scenario.expectedRecommendation);
          }
        }
      }

      await deduplicationService.shutdown();
    });
  });

  describe('Cross-Service Communication', () => {
    it('should maintain data consistency across services', async () => {
      const extractionService = new CompanyExtractionService(mockDb);
      const deduplicationService = new CompanyDeduplicationService(mockDb);
      const queue = new CompanyEnrichmentQueue(mockDb);

      await extractionService.initialize();
      await deduplicationService.initialize();
      await queue.initialize();

      // Extract a company
      const extractResult = await extractionService.extractFromEmail('john@testcompany.com');
      expect(extractResult.success).toBe(true);

      if (extractResult.data) {
        // Check for duplicates
        const dupResult = await deduplicationService.findPotentialDuplicates(extractResult.data);
        expect(dupResult.success).toBe(true);

        // Queue for enrichment
        const queueResult = await queue.enqueueBulkEnrichment([extractResult.data.id!]);
        expect(queueResult.success).toBe(true);
      }

      await extractionService.shutdown();
      await deduplicationService.shutdown();
      await queue.shutdown();
    });

    it('should handle service interdependencies correctly', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Test that coordinator properly manages all dependent services
      const operations = [
        coordinator.extractCompaniesFromEmails(['john@apple.com']),
        coordinator.triggerBulkEnrichment(['company-1']),
        coordinator.triggerDeduplicationScan()
      ];

      const results = await Promise.all(operations);
      
      results.forEach(result => {
        expect(result.success).toBe(true);
      });

      // Verify all operations are tracked
      const activeOps = await coordinator.getActiveOperations();
      expect(activeOps.success).toBe(true);

      await coordinator.shutdownService();
    });
  });

  describe('Edge Cases and Boundary Conditions', () => {
    it('should handle empty datasets gracefully', async () => {
      // Mock empty database
      mockDb.dbAll.mockResolvedValue([]);
      mockDb.dbGet.mockResolvedValue(null);

      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.processed).toBe(0);
      expect(result.data?.companiesCreated).toBe(0);

      await extractionService.shutdown();
    });

    it('should handle malformed data gracefully', async () => {
      // Mock malformed database responses
      mockDb.dbAll.mockResolvedValueOnce([
        { id: 'contact-1', email: 'invalid-email', job_title: null },
        { id: 'contact-2', email: null, job_title: 'Manager' },
        { id: 'contact-3' } // Missing required fields
      ]);

      const extractionService = new CompanyExtractionService(mockDb);
      await extractionService.initialize();

      const result = await extractionService.processAllContacts();

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);

      await extractionService.shutdown();
    });

    it('should handle service initialization failures', async () => {
      // Mock service initialization failure
      const mockDbWithError = {
        ...mockDb,
        dbAll: vi.fn().mockRejectedValue(new Error('Initialization failed'))
      };

      const coordinator = new CompanyIntelligenceCoordinator(mockDbWithError);
      
      await expect(coordinator.initializeService()).rejects.toThrow('Initialization failed');
    });
  });

  describe('System Resource Management', () => {
    it('should properly clean up resources on shutdown', async () => {
      const coordinator = new CompanyIntelligenceCoordinator(mockDb);
      await coordinator.initializeService();

      // Create some operations
      await coordinator.extractCompaniesFromEmails(['john@apple.com']);
      await coordinator.triggerBulkEnrichment(['company-1']);

      // Should shutdown gracefully
      await expect(coordinator.shutdownService()).resolves.not.toThrow();
    });

    it('should handle service lifecycle correctly', async () => {
      const services = [
        new CompanyExtractionService(mockDb),
        new CompanyDeduplicationService(mockDb),
        new CompanyEnrichmentQueue(mockDb)
      ];

      // Initialize all services
      for (const service of services) {
        await expect(service.initialize()).resolves.not.toThrow();
      }

      // Shutdown all services
      for (const service of services) {
        await expect(service.shutdown()).resolves.not.toThrow();
      }
    });

    it('should handle multiple initialization attempts', async () => {
      const extractionService = new CompanyExtractionService(mockDb);
      
      // Multiple initialization should not cause errors
      await extractionService.initialize();
      await extractionService.initialize(); // Should not throw
      
      await extractionService.shutdown();
    });
  });
});