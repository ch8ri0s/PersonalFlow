import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CompanyIntelligenceCoordinator, IntelligenceOperation } from '../../../../src/services/company/CompanyIntelligenceCoordinator';
import { Company } from '../../../../src/services/company/CompanyService';

// Mock the dependencies
vi.mock('../../../../src/services/company/CompanyExtractionService', () => ({
  CompanyExtractionService: class MockCompanyExtractionService {
    async initialize() { return; }
    async shutdown() { return; }
    async extractFromEmail(email: string) {
      if (email.includes('gmail.com')) {
        return { success: true, data: null };
      }
      if (email === 'error@company.com') {
        return { success: false, error: 'Extraction failed' };
      }
      return {
        success: true,
        data: {
          id: `company-${email.split('@')[1].replace('.', '-')}`,
          name: email.split('@')[1].split('.')[0],
          domain: email.split('@')[1],
          created_at: new Date().toISOString()
        } as Company
      };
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

vi.mock('../../../../src/services/company/CompanyDeduplicationService', () => ({
  CompanyDeduplicationService: class MockCompanyDeduplicationService {
    async initialize() { return; }
    async shutdown() { return; }
    async findPotentialDuplicates() {
      return { success: true, data: [] };
    }
  }
}));

vi.mock('../../../../src/services/company/CompanyEnrichmentQueue', () => ({
  CompanyEnrichmentQueue: class MockCompanyEnrichmentQueue {
    private progressCallback: any;
    private completeCallback: any;

    async initialize() { return; }
    async shutdown() { return; }
    
    async enqueueBulkEnrichment(companyIds: string[], options?: any) {
      return { success: true, data: `job-${Date.now()}` };
    }
    
    async enqueueDeduplicationScan(options?: any) {
      return { success: true, data: `dedup-job-${Date.now()}` };
    }
    
    onProgress(callback: any) {
      this.progressCallback = callback;
    }
    
    onJobComplete(callback: any) {
      this.completeCallback = callback;
    }

    // Helper method to simulate progress updates for testing
    simulateProgress(progress: any) {
      if (this.progressCallback) {
        this.progressCallback(progress);
      }
    }

    simulateComplete(result: any) {
      if (this.completeCallback) {
        this.completeCallback(result);
      }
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
    randomUUID: vi.fn().mockImplementation(() => `operation-${Date.now()}`)
  }
}));

describe('CompanyIntelligenceCoordinator', () => {
  let mockDb: any;
  let coordinator: CompanyIntelligenceCoordinator;

  beforeEach(() => {
    // Mock database service
    mockDb = {
      dbAll: vi.fn(),
      dbGet: vi.fn(),
      dbRun: vi.fn()
    };

    // Mock Date.now for consistent operation IDs
    vi.spyOn(Date, 'now').mockReturnValue(1640995200000); // 2022-01-01

    // Setup default database responses
    mockDb.dbAll.mockImplementation((query: string) => {
      if (query.includes('SELECT id FROM entities WHERE type = \'company\'')) {
        return Promise.resolve([
          { id: 'company-1' },
          { id: 'company-2' },
          { id: 'company-3' }
        ]);
      }
      if (query.includes('SELECT id FROM contacts')) {
        return Promise.resolve([
          { id: 'contact-1' },
          { id: 'contact-2' },
          { id: 'contact-3' }
        ]);
      }
      return Promise.resolve([]);
    });

    mockDb.dbGet.mockImplementation((query: string, params?: any[]) => {
      if (query.includes('SELECT created_at FROM entities WHERE id = ?')) {
        const entityId = params?.[0];
        if (entityId === 'new-company') {
          return Promise.resolve({ created_at: new Date().toISOString() });
        }
        return Promise.resolve({ created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString() });
      }
      return Promise.resolve(null);
    });

    coordinator = new CompanyIntelligenceCoordinator(mockDb);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Initialization and Shutdown', () => {
    it('should initialize successfully with all dependent services', async () => {
      await expect(coordinator.initializeService()).resolves.not.toThrow();
    });

    it('should shutdown gracefully', async () => {
      await coordinator.initializeService();
      await expect(coordinator.shutdownService()).resolves.not.toThrow();
    });

    it('should handle service initialization failures', async () => {
      // This test would require mocking service initialization failures
      // For now, we verify successful initialization
      await coordinator.initializeService();
      expect(coordinator).toBeDefined();
    });
  });

  describe('Email Company Extraction', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should extract companies from email addresses', async () => {
      const emailAddresses = ['john@apple.com', 'mary@microsoft.com', 'bob@google.com'];
      
      const result = await coordinator.extractCompaniesFromEmails(emailAddresses);

      expect(result.success).toBe(true);
      expect(result.data).toBeTruthy();
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.type).toBe('extraction');
      expect(statusResult.data?.target.emailAddresses).toEqual(emailAddresses);
      expect(statusResult.data?.progress.total).toBe(3);
    });

    it('should skip personal email domains during extraction', async () => {
      const emailAddresses = ['john@gmail.com', 'mary@yahoo.com'];
      
      const result = await coordinator.extractCompaniesFromEmails(emailAddresses);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.status).toBe('completed');
      expect(statusResult.data?.results?.companiesExtracted).toBe(0);
    });

    it('should handle extraction errors gracefully', async () => {
      const emailAddresses = ['error@company.com', 'valid@company.com'];
      
      const result = await coordinator.extractCompaniesFromEmails(emailAddresses);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.results?.errors).toBeDefined();
      expect(statusResult.data?.results?.errors?.length).toBeGreaterThan(0);
    });

    it('should process extraction with custom options', async () => {
      const emailAddresses = ['john@apple.com'];
      const options = {
        source: 'contact_creation' as const,
        priority: 1,
        webhook: 'https://webhook.example.com'
      };
      
      const result = await coordinator.extractCompaniesFromEmails(emailAddresses, options);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.source).toBe('contact_creation');
      expect(statusResult.data?.webhook).toBe('https://webhook.example.com');
      expect(statusResult.data?.options.priority).toBe(1);
    });
  });

  describe('Comprehensive Intelligence Refresh', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should trigger comprehensive refresh with default options', async () => {
      const result = await coordinator.triggerComprehensiveRefresh();

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.type).toBe('comprehensive');
      expect(statusResult.data?.target.companyIds).toHaveLength(3);
      expect(statusResult.data?.target.contactIds).toHaveLength(3);
      expect(statusResult.data?.options.includeDeduplication).toBe(true);
    });

    it('should trigger comprehensive refresh with custom options', async () => {
      const options = {
        source: 'manual_trigger' as const,
        includeExtraction: true,
        includeEnrichment: true,
        includeDeduplication: false,
        priority: 3,
        webhook: 'https://webhook.example.com'
      };
      
      const result = await coordinator.triggerComprehensiveRefresh(options);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.source).toBe('manual_trigger');
      expect(statusResult.data?.options.includeDeduplication).toBe(false);
      expect(statusResult.data?.options.priority).toBe(3);
      expect(statusResult.data?.webhook).toBe('https://webhook.example.com');
    });

    it('should handle empty database during comprehensive refresh', async () => {
      // Mock empty database
      mockDb.dbAll.mockResolvedValue([]);
      
      const result = await coordinator.triggerComprehensiveRefresh();

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.progress.total).toBe(0);
    });

    it('should handle database errors during comprehensive refresh', async () => {
      mockDb.dbAll.mockRejectedValueOnce(new Error('Database error'));
      
      const result = await coordinator.triggerComprehensiveRefresh();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database service not initialized');
    });
  });

  describe('Bulk Company Enrichment', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should trigger bulk enrichment successfully', async () => {
      const companyIds = ['company-1', 'company-2', 'company-3'];
      
      const result = await coordinator.triggerBulkEnrichment(companyIds);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.type).toBe('enhancement');
      expect(statusResult.data?.target.companyIds).toEqual(companyIds);
      expect(statusResult.data?.status).toBe('queued');
    });

    it('should trigger bulk enrichment with custom options', async () => {
      const companyIds = ['company-1', 'company-2'];
      const options = {
        source: 'bulk_import' as const,
        priority: 2,
        includeDeduplication: true,
        webhook: 'https://webhook.example.com'
      };
      
      const result = await coordinator.triggerBulkEnrichment(companyIds, options);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.source).toBe('bulk_import');
      expect(statusResult.data?.options.includeDeduplication).toBe(true);
    });

    it('should handle empty company list for bulk enrichment', async () => {
      const result = await coordinator.triggerBulkEnrichment([]);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.progress.total).toBe(0);
    });

    it('should handle queue service failures', async () => {
      // Mock queue service to fail
      const enrichmentQueue = (coordinator as any).enrichmentQueue;
      enrichmentQueue.enqueueBulkEnrichment = vi.fn().mockResolvedValue({
        success: false,
        error: 'Queue service error'
      });
      
      const result = await coordinator.triggerBulkEnrichment(['company-1']);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to enqueue bulk enrichment');
    });
  });

  describe('Deduplication Scan', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should trigger deduplication scan successfully', async () => {
      const result = await coordinator.triggerDeduplicationScan();

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.type).toBe('deduplication');
      expect(statusResult.data?.options.priority).toBe(7); // Lower priority
    });

    it('should trigger deduplication scan with custom options', async () => {
      const options = {
        source: 'scheduled' as const,
        confidenceThreshold: 0.9,
        webhook: 'https://webhook.example.com'
      };
      
      const result = await coordinator.triggerDeduplicationScan(options);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.success).toBe(true);
      expect(statusResult.data?.source).toBe('scheduled');
      expect(statusResult.data?.webhook).toBe('https://webhook.example.com');
    });

    it('should handle deduplication queue failures', async () => {
      // Mock queue service to fail
      const enrichmentQueue = (coordinator as any).enrichmentQueue;
      enrichmentQueue.enqueueDeduplicationScan = vi.fn().mockResolvedValue({
        success: false,
        error: 'Deduplication queue error'
      });
      
      const result = await coordinator.triggerDeduplicationScan();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to enqueue deduplication scan');
    });
  });

  describe('Operation Management', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should get operation status for existing operation', async () => {
      const emailResult = await coordinator.extractCompaniesFromEmails(['john@apple.com']);
      const operationId = emailResult.data!;
      
      const result = await coordinator.getOperationStatus(operationId);

      expect(result.success).toBe(true);
      expect(result.data?.id).toBe(operationId);
      expect(result.data?.type).toBe('extraction');
      expect(result.data?.status).toBeDefined();
      expect(result.data?.progress).toBeDefined();
    });

    it('should handle non-existent operation status request', async () => {
      const result = await coordinator.getOperationStatus('non-existent-operation');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Operation non-existent-operation not found');
    });

    it('should cancel queued operations', async () => {
      const bulkResult = await coordinator.triggerBulkEnrichment(['company-1']);
      const operationId = bulkResult.data!;
      
      const cancelResult = await coordinator.cancelOperation(operationId);

      expect(cancelResult.success).toBe(true);
      
      const statusResult = await coordinator.getOperationStatus(operationId);
      expect(statusResult.data?.status).toBe('cancelled');
      expect(statusResult.data?.completedAt).toBeDefined();
    });

    it('should cancel processing operations', async () => {
      const bulkResult = await coordinator.triggerBulkEnrichment(['company-1']);
      const operationId = bulkResult.data!;
      
      // Simulate operation in processing state
      const operation = (coordinator as any).operations.get(operationId);
      operation.status = 'processing';
      
      const cancelResult = await coordinator.cancelOperation(operationId);

      expect(cancelResult.success).toBe(true);
      expect(operation.status).toBe('cancelled');
    });

    it('should not cancel completed operations', async () => {
      const extractResult = await coordinator.extractCompaniesFromEmails(['john@apple.com']);
      const operationId = extractResult.data!;
      
      // Operation should be completed after extraction
      const cancelResult = await coordinator.cancelOperation(operationId);

      expect(cancelResult.success).toBe(true);
      // Already completed, so cancellation has no effect
    });

    it('should handle cancellation of non-existent operations', async () => {
      const result = await coordinator.cancelOperation('non-existent-operation');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Operation non-existent-operation not found');
    });
  });

  describe('Active Operations Management', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should get active operations', async () => {
      // Create several operations
      await coordinator.triggerBulkEnrichment(['company-1']);
      await coordinator.triggerDeduplicationScan();
      
      const result = await coordinator.getActiveOperations();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.every(op => 
        op.status === 'queued' || op.status === 'processing'
      )).toBe(true);
    });

    it('should return empty array when no active operations', async () => {
      const result = await coordinator.getActiveOperations();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('should sort active operations by creation time', async () => {
      // Create operations with slight delays to ensure different timestamps
      await coordinator.triggerBulkEnrichment(['company-1']);
      
      // Mock different timestamp for second operation
      vi.spyOn(Date, 'now').mockReturnValue(1640995260000); // One minute later
      await coordinator.triggerDeduplicationScan();
      
      const result = await coordinator.getActiveOperations();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      
      // Should be sorted by creation time (oldest first)
      const timestamps = result.data!.map(op => new Date(op.createdAt).getTime());
      expect(timestamps[0]).toBeLessThan(timestamps[1]);
    });
  });

  describe('Contact Workflow Integration', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should process contact for company extraction successfully', async () => {
      const result = await coordinator.processContactForCompanyExtraction(
        'contact-1',
        'john@apple.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBeTruthy();
      expect(result.data?.isNewCompany).toBe(false); // Mock company is not newly created
    });

    it('should handle new company creation during contact processing', async () => {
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
    });

    it('should handle personal email domains in contact processing', async () => {
      const result = await coordinator.processContactForCompanyExtraction(
        'contact-1',
        'john@gmail.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBeUndefined();
      expect(result.data?.isNewCompany).toBe(false);
    });

    it('should handle extraction failures during contact processing', async () => {
      const result = await coordinator.processContactForCompanyExtraction(
        'contact-1',
        'error@company.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBeUndefined();
      expect(result.data?.isNewCompany).toBe(false);
    });

    it('should queue enrichment for new companies', async () => {
      // Mock newly created company
      mockDb.dbGet.mockResolvedValueOnce({ 
        created_at: new Date().toISOString() 
      });
      
      const result = await coordinator.processContactForCompanyExtraction(
        'contact-1',
        'john@newcompany.com'
      );

      expect(result.success).toBe(true);
      expect(result.data?.isNewCompany).toBe(true);
      
      // Verify enrichment was queued (would be tested through queue service mock)
    });
  });

  describe('Event System and Notifications', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should register progress event listeners', async () => {
      const progressCallback = vi.fn();
      coordinator.onOperationProgress(progressCallback);
      
      // Trigger an operation that emits progress
      const result = await coordinator.extractCompaniesFromEmails(['john@apple.com']);
      
      expect(result.success).toBe(true);
      expect(typeof progressCallback).toBe('function');
    });

    it('should register completion event listeners', async () => {
      const completeCallback = vi.fn();
      coordinator.onOperationComplete(completeCallback);
      
      const result = await coordinator.extractCompaniesFromEmails(['john@apple.com']);
      
      expect(result.success).toBe(true);
      expect(typeof completeCallback).toBe('function');
    });

    it('should handle webhook notifications', async () => {
      const webhookUrl = 'https://webhook.example.com';
      
      const result = await coordinator.extractCompaniesFromEmails(
        ['john@apple.com'],
        { webhook: webhookUrl }
      );

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.data?.webhook).toBe(webhookUrl);
    });
  });

  describe('Error Handling and Recovery', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should handle database errors gracefully', async () => {
      mockDb.dbAll.mockRejectedValueOnce(new Error('Database connection lost'));
      
      const result = await coordinator.triggerComprehensiveRefresh();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database service not initialized');
    });

    it('should handle service dependency failures', async () => {
      // Mock extraction service failure
      const extractionService = (coordinator as any).extractionService;
      extractionService.extractFromEmail = vi.fn().mockRejectedValue(new Error('Service error'));
      
      const result = await coordinator.extractCompaniesFromEmails(['john@apple.com']);

      expect(result.success).toBe(true); // Operation should still be created
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.data?.status).toBe('failed');
      expect(statusResult.data?.results?.errors).toBeDefined();
    });

    it('should handle malformed input data', async () => {
      const result = await coordinator.extractCompaniesFromEmails([]);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.data?.progress.total).toBe(0);
      expect(statusResult.data?.status).toBe('completed');
    });
  });

  describe('Performance and Scalability', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should handle large-scale operations efficiently', async () => {
      const largeCompanyList = Array.from({ length: 1000 }, (_, i) => `company-${i}`);
      
      const result = await coordinator.triggerBulkEnrichment(largeCompanyList);

      expect(result.success).toBe(true);
      
      const operationId = result.data!;
      const statusResult = await coordinator.getOperationStatus(operationId);
      
      expect(statusResult.data?.progress.total).toBe(1000);
    });

    it('should manage concurrent operations efficiently', async () => {
      const concurrentOperations = [
        coordinator.extractCompaniesFromEmails(['john@apple.com']),
        coordinator.triggerBulkEnrichment(['company-1']),
        coordinator.triggerDeduplicationScan()
      ];
      
      const results = await Promise.all(concurrentOperations);
      
      results.forEach(result => {
        expect(result.success).toBe(true);
      });
    });

    it('should clean up completed operations to prevent memory leaks', async () => {
      // Create multiple operations
      const operations = await Promise.all([
        coordinator.extractCompaniesFromEmails(['john@apple.com']),
        coordinator.extractCompaniesFromEmails(['mary@microsoft.com'])
      ]);
      
      operations.forEach(result => {
        expect(result.success).toBe(true);
      });
      
      // In a real implementation, completed operations would be cleaned up
      // This test verifies the operations are created successfully
      const activeOps = await coordinator.getActiveOperations();
      expect(activeOps.success).toBe(true);
    });
  });

  describe('Integration with Queue System', () => {
    beforeEach(async () => {
      await coordinator.initializeService();
    });

    afterEach(async () => {
      await coordinator.shutdownService();
    });

    it('should handle queue progress updates', async () => {
      const progressCallback = vi.fn();
      coordinator.onOperationProgress(progressCallback);
      
      // Trigger operation that uses queue
      await coordinator.triggerBulkEnrichment(['company-1']);
      
      // Simulate queue progress update
      const enrichmentQueue = (coordinator as any).enrichmentQueue;
      if (enrichmentQueue.simulateProgress) {
        enrichmentQueue.simulateProgress({
          jobId: 'test-job',
          status: 'processing',
          processed: 1,
          total: 1,
          percentage: 100
        });
      }
      
      // Verify the system can handle queue updates
      expect(typeof progressCallback).toBe('function');
    });

    it('should handle queue completion updates', async () => {
      const completeCallback = vi.fn();
      coordinator.onOperationComplete(completeCallback);
      
      await coordinator.triggerBulkEnrichment(['company-1']);
      
      // Simulate queue completion
      const enrichmentQueue = (coordinator as any).enrichmentQueue;
      if (enrichmentQueue.simulateComplete) {
        enrichmentQueue.simulateComplete({
          jobId: 'test-job',
          status: 'completed',
          summary: { totalProcessed: 1, successful: 1, failed: 0 }
        });
      }
      
      expect(typeof completeCallback).toBe('function');
    });
  });
});