/**
 * BulkImportService Test Suite
 *
 * Purpose: Test bulk import operations with batching, deduplication, and error handling:
 * - Batch processing with configurable batch sizes
 * - Progress tracking and callbacks
 * - Automatic deduplication for Contacts, Companies, Emails
 * - Transaction safety for each batch
 * - Error handling (fail_on_error vs continue on error)
 * - Relation creation for imported entities
 * - Pre-import validation
 * - Import statistics and reporting
 *
 * These tests ensure BulkImportService can reliably handle large-scale
 * data imports with proper error handling and performance optimization.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { BulkImportService } from '../../../../src/services/kg/workflows/BulkImportService';
import type {
  BulkImportItem,
  BulkImportProgress,
} from '../../../../src/services/kg/workflows/BulkImportService';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';
import type { ServiceResult } from '../../../../src/types/services';
import type { Entity } from '../../../../src/services/kg/EntityServiceFacade';

// Mock services
class MockEntityService {
  public createEntity = vi.fn();
  public updateEntity = vi.fn();
}

class MockRelationshipService {
  public createRelation = vi.fn();
}

class MockSearchService {
  public findByEmail = vi.fn();
  public searchByName = vi.fn();
  public findDuplicateContacts = vi.fn();
  public findDuplicates = vi.fn();
}

class MockDatabaseService {
  public beginTransaction = vi.fn();
  public commit = vi.fn();
  public rollback = vi.fn();
  public db: any = {
    transaction: vi.fn(),
  };
}

describe('BulkImportService - Comprehensive Tests', () => {
  let bulkImportService: BulkImportService;
  let mockDb: MockDatabaseService;
  let mockEntityService: MockEntityService;
  let mockRelationshipService: MockRelationshipService;
  let mockSearchService: MockSearchService;
  let transactionManager: TransactionManager;

  beforeEach(() => {
    mockDb = new MockDatabaseService();
    mockEntityService = new MockEntityService();
    mockRelationshipService = new MockRelationshipService();
    mockSearchService = new MockSearchService();
    transactionManager = new TransactionManager(mockDb as any);

    bulkImportService = new BulkImportService(
      mockDb as any,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      transactionManager
    );

    // Default mock implementations
    mockDb.beginTransaction.mockImplementation(() => {});
    mockDb.commit.mockImplementation(() => {});
    mockDb.rollback.mockImplementation(() => {});

    // Support both signatures: createEntity(type, data) and createEntity({ type, data, userId })
    mockEntityService.createEntity.mockImplementation(
      (typeOrOptions: any, data?: any) => {
        const type =
          typeof typeOrOptions === 'string'
            ? typeOrOptions
            : typeOrOptions.type;
        const entityData =
          typeof typeOrOptions === 'string' ? data : typeOrOptions.data;

        return Promise.resolve({
          success: true,
          data: {
            id: `${type.toLowerCase()}-${Date.now()}-${Math.random()}`,
            type,
            name: entityData.first_name || entityData.name || 'Entity',
            properties: entityData,
            created_at: new Date().toISOString(),
          },
        });
      }
    );

    // Support both signatures: updateEntity(id, data) and updateEntity({ id, data, userId })
    mockEntityService.updateEntity.mockImplementation(
      (idOrOptions: any, updates?: any) => {
        const id =
          typeof idOrOptions === 'string' ? idOrOptions : idOrOptions.id;
        const data =
          typeof idOrOptions === 'string' ? updates : idOrOptions.data;

        return Promise.resolve({
          success: true,
          data: {
            id,
            type: 'Contact',
            name: data.first_name || 'Updated',
            properties: data,
            updated_at: new Date().toISOString(),
          },
        });
      }
    );

    mockSearchService.findByEmail.mockResolvedValue({
      success: true,
      data: [],
    });
    mockSearchService.searchByName.mockResolvedValue({
      success: true,
      data: [],
    });
    mockSearchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Test Group 1: Basic Bulk Import', () => {
    it('should import multiple contacts in a single batch', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
        {
          entity_type: 'Contact',
          data: {
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@example.com',
          },
        },
        {
          entity_type: 'Contact',
          data: {
            first_name: 'Bob',
            last_name: 'Johnson',
            email: 'bob@example.com',
          },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        batch_size: 10,
        auto_deduplicate: false,
        create_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.created.length).toBe(3);
      expect(result.data!.total_processed).toBe(3);
      expect(result.data!.errors.length).toBe(0);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(3);
    });

    it('should import mixed entity types (Contacts, Companies, Emails)', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John', last_name: 'Doe' },
        },
        {
          entity_type: 'Company',
          data: { name: 'Acme Corp', industry: 'Technology' },
        },
        {
          entity_type: 'Email',
          data: { address: 'info@acme.com' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        batch_size: 10,
        auto_deduplicate: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(3);
      // Verify calls were made (actual signature is object-based, not positional)
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(3);

      // Verify the object signatures used
      const calls = mockEntityService.createEntity.mock.calls;
      expect(calls[0][0]).toMatchObject({
        type: 'Contact',
        data: expect.any(Object),
      });
      expect(calls[1][0]).toMatchObject({
        type: 'Company',
        data: expect.any(Object),
      });
      expect(calls[2][0]).toMatchObject({
        type: 'Email',
        data: expect.any(Object),
      });
    });

    it('should handle empty data array gracefully', async () => {
      const result = await bulkImportService.bulkImport({
        data: [],
        batch_size: 10,
      });

      // BulkImportService throws ValidationError for empty data (wrapped by safeExecute)
      expect(result.success).toBe(false);
      expect(result.error).toContain('No data or items provided');
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should include processing time in results', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John', last_name: 'Doe' },
        },
      ];

      const result = await bulkImportService.bulkImport({ data });

      expect(result.success).toBe(true);
      expect(result.data!.processing_time_ms).toBeGreaterThanOrEqual(0);
      expect(typeof result.data!.processing_time_ms).toBe('number');
    });
  });

  describe('Test Group 2: Batch Processing', () => {
    it('should process data in batches of specified size', async () => {
      const data: BulkImportItem[] = Array.from({ length: 25 }, (_, i) => ({
        entity_type: 'Contact' as const,
        data: { first_name: `Contact${i}`, last_name: 'Test' },
      }));

      const result = await bulkImportService.bulkImport({
        data,
        batch_size: 10,
        auto_deduplicate: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(25);
      expect(result.data!.total_processed).toBe(25);
      // Should process in 3 batches: 10 + 10 + 5
    });

    it('should process small batch sizes (batch_size = 1)', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John', last_name: 'Doe' },
        },
        {
          entity_type: 'Contact',
          data: { first_name: 'Jane', last_name: 'Smith' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        batch_size: 1,
        auto_deduplicate: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(2);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2);
    });

    it('should use default batch size of 50 when not specified', async () => {
      const data: BulkImportItem[] = Array.from({ length: 10 }, (_, i) => ({
        entity_type: 'Contact' as const,
        data: { first_name: `Contact${i}` },
      }));

      const result = await bulkImportService.bulkImport({ data });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(10);
    });
  });

  describe('Test Group 3: Progress Tracking', () => {
    it('should notify progress callbacks during import', async () => {
      const progressUpdates: BulkImportProgress[] = [];
      const progressCallback = vi.fn((progress: BulkImportProgress) => {
        progressUpdates.push(progress);
      });

      bulkImportService.onProgress(progressCallback);

      const data: BulkImportItem[] = Array.from({ length: 15 }, (_, i) => ({
        entity_type: 'Contact' as const,
        data: { first_name: `Contact${i}` },
      }));

      await bulkImportService.bulkImport({
        data,
        batch_size: 5,
        auto_deduplicate: false,
      });

      expect(progressCallback).toHaveBeenCalled();
      expect(progressUpdates.length).toBeGreaterThan(0);

      // Verify progress structure
      const lastProgress = progressUpdates[progressUpdates.length - 1];
      expect(lastProgress.total).toBe(15);
      expect(lastProgress.processed).toBe(15);
      expect(lastProgress.total_batches).toBe(3);
      expect(lastProgress.current_batch).toBe(3);
    });

    it('should remove progress callbacks correctly', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      bulkImportService.onProgress(callback1);
      bulkImportService.onProgress(callback2);

      // Remove first callback
      bulkImportService.removeProgressCallback(callback1);

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John' },
        },
      ];

      await bulkImportService.bulkImport({ data });

      expect(callback1).not.toHaveBeenCalled();
      expect(callback2).toHaveBeenCalled();
    });

    it('should handle errors in progress callbacks gracefully', async () => {
      const errorCallback = vi.fn(() => {
        throw new Error('Callback error');
      });
      const validCallback = vi.fn();

      bulkImportService.onProgress(errorCallback);
      bulkImportService.onProgress(validCallback);

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John' },
        },
      ];

      const result = await bulkImportService.bulkImport({ data });

      // Import should succeed despite callback error
      expect(result.success).toBe(true);
      expect(validCallback).toHaveBeenCalled();
    });
  });

  describe('Test Group 4: Deduplication', () => {
    it('should detect duplicate contact by email and update instead of create', async () => {
      const existingEntity: Entity = {
        id: 'existing-contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // BulkImportDuplication uses findDuplicates, not findByEmail
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [{ entity: existingEntity, similarity: 0.9 }],
      });

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      // BulkImportService uses 'merged' array for deduplicated entities, not 'updated'
      expect(result.data!.merged.length).toBe(1);
      expect(result.data!.created.length).toBe(0);
      // Verify updateEntity was called with object signature
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'existing-contact-1',
          data: expect.any(Object),
        })
      );
    });

    it('should detect duplicate contact by name when email not available', async () => {
      const existingEntity: Entity = {
        id: 'existing-contact-2',
        type: 'Contact',
        name: 'Jane Smith',
        properties: { first_name: 'Jane', last_name: 'Smith' },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // BulkImportDuplication uses findDuplicates, not findDuplicateContacts
      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [{ entity: existingEntity, similarity: 0.8 }],
      });

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'Jane', last_name: 'Smith' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      // BulkImportService uses 'merged' array for deduplicated entities, not 'updated'
      expect(result.data!.merged.length).toBe(1);
      expect(result.data!.created.length).toBe(0);
    });

    it('should detect duplicate company by name', async () => {
      const existingCompany: Entity = {
        id: 'existing-company-1',
        type: 'Company',
        name: 'Acme Corp',
        properties: { name: 'Acme Corp' },
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [existingCompany],
      });

      const data: BulkImportItem[] = [
        {
          entity_type: 'Company',
          data: { name: 'Acme Corp', industry: 'Tech' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      // BulkImportService uses 'merged' array for deduplicated entities, not 'updated'
      expect(result.data!.merged.length).toBe(1);
    });

    it('should create new entity when deduplication is disabled', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [{ id: 'existing' } as Entity],
      });

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John', email: 'john@example.com' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        auto_deduplicate: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(1);
      expect(result.data!.updated.length).toBe(0);
    });
  });

  describe('Test Group 5: Error Handling', () => {
    it('should continue on error when fail_on_error is false', async () => {
      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'success-1' },
        } as any)
        .mockResolvedValueOnce({ success: false, error: 'Creation failed' })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'success-2' },
        } as any);

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John' },
        },
        {
          entity_type: 'Contact',
          data: { first_name: 'Jane' },
        },
        {
          entity_type: 'Contact',
          data: { first_name: 'Bob' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        fail_on_error: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.created.length).toBe(2);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0].index).toBe(1);
      expect(result.data!.errors[0].error).toContain('Creation failed');
    });

    it('should throw error and stop when fail_on_error is true', async () => {
      // fail_on_error only triggers on BATCH-LEVEL failures (transaction failures)
      // Individual item errors are ALWAYS caught and recorded
      // To test fail_on_error, we need to make the entire batch fail
      // This happens when withTransaction itself throws (e.g., database locked)

      // Mock transaction failure
      const originalWithTransaction =
        transactionManager.withTransaction.bind(transactionManager);
      transactionManager.withTransaction = vi
        .fn()
        .mockRejectedValueOnce(new Error('Database transaction failed'));

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John' },
        },
        {
          entity_type: 'Contact',
          data: { first_name: 'Jane' },
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        fail_on_error: true,
      });

      // With fail_on_error=true, batch-level failures cause the entire import to fail
      expect(result.success).toBe(false);
      expect(result.error).toContain('Database transaction failed');

      // Restore original
      transactionManager.withTransaction = originalWithTransaction;
    });

    it('should record errors with correct index and item details', async () => {
      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Validation error',
      });

      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'Invalid' },
          external_id: 'ext-123',
        },
      ];

      const result = await bulkImportService.bulkImport({
        data,
        fail_on_error: false,
      });

      expect(result.success).toBe(true);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0]).toMatchObject({
        index: 0,
        item: data[0],
        error: 'Validation error',
      });
    });
  });

  describe('Test Group 6: Data Validation', () => {
    it('should validate import data and return errors for missing entity_type', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: '' as any,
          data: { first_name: 'John' },
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.valid).toBe(false);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0]).toContain('entity_type is required');
    });

    it('should validate that data field is an object', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: null as any,
        },
        {
          entity_type: 'Contact',
          data: 'invalid' as any,
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.valid).toBe(false);
      expect(result.data!.errors.length).toBe(2);
    });

    it('should warn for Contact without first_name, last_name, or email', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { bio: 'Some bio' },
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.warnings.length).toBe(1);
      expect(result.data!.warnings[0]).toContain('should have at least');
    });

    it('should error for Company without name', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Company',
          data: { industry: 'Tech' },
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.valid).toBe(false);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0]).toContain('must have a name');
    });

    it('should error for Email without address', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Email',
          data: { type: 'work' },
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.valid).toBe(false);
      expect(result.data!.errors.length).toBe(1);
      expect(result.data!.errors[0]).toContain('must have an address');
    });

    it('should pass validation for valid data', async () => {
      const data: BulkImportItem[] = [
        {
          entity_type: 'Contact',
          data: { first_name: 'John', last_name: 'Doe' },
        },
        {
          entity_type: 'Company',
          data: { name: 'Acme Corp' },
        },
        {
          entity_type: 'Email',
          data: { address: 'test@example.com' },
        },
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data!.valid).toBe(true);
      expect(result.data!.errors.length).toBe(0);
    });
  });

  describe('Test Group 7: Import Statistics', () => {
    it('should calculate success rate correctly', () => {
      const importResult = {
        total_processed: 100,
        created: Array(60).fill({}) as Entity[],
        updated: Array(30).fill({}) as Entity[],
        merged: Array(5).fill({}) as Entity[],
        errors: [],
        warnings: [],
        processing_time_ms: 5000,
      };

      const stats = bulkImportService.getImportStatistics(importResult);

      expect(stats.success_rate).toBe(0.95); // (60 + 30 + 5) / 100
      expect(stats.total_entities_affected).toBe(95);
    });

    it('should calculate average processing time per item', () => {
      const importResult = {
        total_processed: 50,
        created: [] as Entity[],
        updated: [] as Entity[],
        merged: [] as Entity[],
        errors: [],
        warnings: [],
        processing_time_ms: 10000,
      };

      const stats = bulkImportService.getImportStatistics(importResult);

      expect(stats.average_processing_time_per_item).toBe(200); // 10000 / 50
    });

    it('should handle zero processed items gracefully', () => {
      const importResult = {
        total_processed: 0,
        created: [] as Entity[],
        updated: [] as Entity[],
        merged: [] as Entity[],
        errors: [],
        warnings: [],
        processing_time_ms: 0,
      };

      const stats = bulkImportService.getImportStatistics(importResult);

      expect(stats.success_rate).toBe(0); // 0/0 guarded
      expect(stats.total_entities_affected).toBe(0);
    });
  });
});
